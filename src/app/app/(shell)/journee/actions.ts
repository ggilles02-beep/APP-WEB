"use server";

import { pourboiresDeJournee } from "@/lib/pourboires";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor, optionsCaisse } from "@/lib/metiers";
import { parseEuros } from "@/lib/money";
import { currentPoste } from "@/lib/poste";
import { logEvent } from "@/lib/events";
import { openTotals } from "@/lib/sales";
import { countedSinceLastZ, makeZ, openDays, operationsDuJour } from "@/lib/journees";
import { reglage } from "@/lib/reglages-caisse";
import { logout } from "@/app/(auth)/actions";
import { todayParis } from "@/lib/encaissements";
import { abandonnerBrouillon, attenteDeCaisse, lireAttente } from "@/lib/attente";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const fr = (c: number) => (c / 100).toFixed(2).replace(".", ",") + " €";

export async function ouvrirJournee(f: FormData) {
  const { user, tenant, d } = await requireUser();
  const s = tenant.settings;
  const poste = await currentPoste(s);
  // Un vendeur sur un poste déclaré ne peut ouvrir que la caisse de ce poste.
  const code = user.role !== "gerant" && poste ? poste.caisseCode : str(f, "caisse");
  const caisse = caissesFor(s).find((c) => c.code === code && !c.unavailable);
  if (!caisse) redirect("/app/journee/ouverture?err=caisse");
  // Date du jour imposée à un vendeur (confort de l'audit) ; seul le gérant peut ouvrir à une autre date.
  const date = user.role === "gerant" && /^\d{4}-\d{2}-\d{2}$/.test(str(f, "date")) ? str(f, "date") : todayParis();
  const counted = str(f, "fundCounted");
  const fund = counted ? Number(counted) : parseEuros(str(f, "fund"));
  const seller = str(f, "seller").slice(0, 60) || user.name;
  try {
    await db.insert(schema.days).values({
      tenantId: tenant.id, caisseCode: caisse.code, caisseLabel: caisse.label, workDate: date,
      openingFundCents: Math.max(0, fund || 0), sellerName: seller, openedBy: user.name,
    });
  } catch {
    redirect(`/app/journee/ouverture?err=deja&caisse=${caisse.code}`);
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Ouverture de journée : ${caisse.label} (${date.split("-").reverse().join("/")}), fonds ${fr(fund || 0)}` });
  // Brouillons restés en attente d'un jour précédent : signalés à l'ouverture.
  const anciens = (await lireAttente(tenant.id)).filter((x) => x.jour && x.jour < date).length;
  revalidatePath("/app", "layout");
  redirect(f.get("thenSell") ? `/app/caisse${anciens ? "?attente=1" : ""}` : `/app/journee/ouverture?ok=${caisse.code}${anciens ? `&attente=${anciens}` : ""}`);
}

export async function fermerJournee(f: FormData) {
  const { user, tenant, d } = await requireUser();
  if (!d.action("cloture")) redirect("/app");
  const id = str(f, "id");
  const day = await db.query.days.findFirst({ where: and(eq(schema.days.id, id), eq(schema.days.tenantId, tenant.id), eq(schema.days.status, "open")) });
  if (!day) redirect("/app/journee/fermeture");
  // Un ticket en attente est un brouillon : la fermeture est refusée tant qu'il en reste (reprendre ou abandonner).
  if ((await attenteDeCaisse(tenant.id, day.caisseCode)).length) redirect(`/app/journee/fermeture?id=${day.id}&err=attente`);
  const t = await openTotals(tenant.id, day.id);
  const ops = await operationsDuJour(tenant.id, day.id);
  const expected = day.openingFundCents + (t.byPayment.especes ?? 0) + ops.especes + (await pourboiresDeJournee(tenant.id, day.id)).especes; // pourboires en espèces : dans le tiroir, hors ventes
  const counted = str(f, "counted") ? Number(str(f, "counted")) : null;
  // Fiche caisse › Fin de journée : comptage obligatoire, écart toléré sans remarque.
  const caisseJour = caissesFor(tenant.settings).find((c) => c.code === day.caisseCode);
  const OF = optionsCaisse(caisseJour).fin;
  const controle = reglage<boolean>(caisseJour?.prefs, "controleCaisse") !== false;
  if (controle && reglage<boolean>(caisseJour?.prefs, "enveloppe") === true && !str(f, "enveloppe")) redirect(`/app/journee/fermeture?id=${day.id}&err=enveloppe`);
  if (controle && reglage<boolean>(caisseJour?.prefs, "motiverEcarts") === true && counted !== null && counted !== expected && !str(f, "note")) redirect(`/app/journee/fermeture?id=${day.id}&err=motif`);
  if (OF.comptageObligatoire && counted === null) redirect(`/app/journee/fermeture?id=${day.id}&err=comptage`);
  if (OF.ecartTolereCents > 0 && counted !== null && Math.abs(counted - expected) > OF.ecartTolereCents && !str(f, "note")) redirect(`/app/journee/fermeture?id=${day.id}&err=ecart`);
  await db
    .update(schema.days)
    .set({
      status: "closed", closedAt: new Date(), closedBy: user.name, salesCount: t.salesCount, totalCents: t.totalCents,
      expectedCashCents: expected, countedCashCents: counted, note: [str(f, "enveloppe") ? `Enveloppe n° ${str(f, "enveloppe")}` : "", str(f, "note")].filter(Boolean).join(" · ").slice(0, 500) || null,
    })
    .where(eq(schema.days.id, day.id));
  const ecart = counted === null ? "non compté" : `écart ${counted - expected >= 0 ? "+" : ""}${fr(counted - expected)}`;
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Fermeture de journée : ${day.caisseLabel}, ${t.salesCount} vente(s), ${fr(t.totalCents)}, ${ecart}` });
  let z = 0;
  if (f.get("z") === "on" && !(await openDays(tenant.id)).length) {
    try {
      z = await makeZ(tenant.id, user, await countedSinceLastZ(tenant.id));
    } catch {
      z = 0; // aucune vente à clôturer
    }
  }
  revalidatePath("/app", "layout");
  // Fiche caisse > Journée : déconnexion en fin de journée.
  if (reglage<boolean>(caisseJour?.prefs, "deconnexionFin") === true) await logout();
  redirect(`/app/journee/historique?ferme=${day.id}${z ? `&z=${z}` : ""}`);
}

/** Abandon d'un ticket en attente depuis la fermeture de journée (journalisé). */
export async function abandonnerAttente(f: FormData) {
  const { user, tenant, d } = await requireUser();
  if (!d.action("cloture")) redirect("/app");
  await abandonnerBrouillon(tenant, user, str(f, "ticket"));
  revalidatePath("/app/journee/fermeture");
  redirect(`/app/journee/fermeture?id=${str(f, "id")}`);
}
