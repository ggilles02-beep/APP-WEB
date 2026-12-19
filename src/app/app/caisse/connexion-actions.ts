"use server";

import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { caissesFor, optionsCaisse, type TenantSettings } from "@/lib/metiers";
import { logEvent } from "@/lib/events";
import { todayParis } from "@/lib/encaissements";

/** Empreinte des réglages qui touchent une caisse : si elle change, l'écran de caisse se recharge (paramétrage dans les deux sens). */
function versionCaisse(s: TenantSettings, code: string) {
  const c = caissesFor(s).find((x) => x.code === code);
  const txt = JSON.stringify({ c: c ? { ...c, updatedAt: "", updatedBy: "" } : null, pm: s.paymentMethods, pl: s.posLayout ?? null, logo: s.posLogo ?? null, msg: s.dailyMessage ?? null });
  let h = 5381;
  for (let i = 0; i < txt.length; i++) h = ((h << 5) + h + txt.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Signal de présence d'un poste (caisse ou borne de prix), toutes les 20 s. Renvoie la version des réglages de la caisse. */
export async function signalerPoste(p: { poste: string; caisse: string; type?: "caisse" | "borne"; appareil?: string }) {
  const { user, tenant } = await requireUser();
  const poste = String(p.poste ?? "").slice(0, 64);
  const caisse = String(p.caisse ?? "").slice(0, 20);
  if (!poste || !caisse) return { version: "" };
  const type = p.type === "borne" ? "borne" : "caisse";
  const appareil = String(p.appareil ?? "").slice(0, 200);
  await db
    .insert(schema.caissesConnexions)
    .values({ tenantId: tenant.id, poste, type, caisseCode: caisse, userName: user.name, appareil })
    .onConflictDoUpdate({
      target: [schema.caissesConnexions.tenantId, schema.caissesConnexions.poste],
      set: {
        type, caisseCode: caisse, userName: user.name, appareil, lastSeen: new Date(),
        // Une reconnexion après plus de 2 minutes de silence repart d'une nouvelle session.
        openedAt: sql`case when ${schema.caissesConnexions.lastSeen} < now() - interval '2 minutes' then now() else ${schema.caissesConnexions.openedAt} end`,
      },
    });
  return { version: versionCaisse(tenant.settings, caisse) };
}

/** Le poste se ferme (onglet fermé, changement de caisse) : il n'apparaît plus comme connecté. */
export async function quitterPoste(poste: string) {
  const { tenant } = await requireUser();
  await db
    .update(schema.caissesConnexions)
    .set({ lastSeen: sql`now() - interval '1 hour'` })
    .where(and(eq(schema.caissesConnexions.tenantId, tenant.id), eq(schema.caissesConnexions.poste, String(poste).slice(0, 64))));
}

/** Ouverture automatique de la journée (fiche caisse › Journées) : fonds habituel, vendeur = utilisateur connecté. */
export async function ouvrirJourneeAuto(code: string) {
  const { user, tenant } = await requireUser();
  const c = caissesFor(tenant.settings).find((x) => x.code === code && !x.unavailable);
  if (!c || optionsCaisse(c).journees.ouverture !== "automatique") return { ok: false };
  const ouverte = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenant.id), eq(schema.days.caisseCode, c.code), eq(schema.days.status, "open")) });
  if (ouverte) return { ok: true };
  try {
    await db.insert(schema.days).values({
      tenantId: tenant.id, caisseCode: c.code, caisseLabel: c.label, workDate: todayParis(),
      openingFundCents: c.fund.amountCents, sellerName: user.name, openedBy: user.name,
    });
  } catch {
    return { ok: false };
  }
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Ouverture automatique de journée : ${c.label}` });
  return { ok: true };
}

/** Opération de caisse saisie sur l'écran de vente (journée ouverte de la caisse obligatoire). */
export async function enregistrerOperationCaisse(p: { caisse: string; operation: string; montantCents: number; reglement?: string; commentaire?: string }) {
  const { user, tenant } = await requireUser();
  const { operationsCaisse, modesOperation } = await import("@/lib/modes-paiement");
  const op = operationsCaisse(tenant.settings).find((o) => o.code === p.operation && o.actif);
  if (!op) return { ok: false, error: "Opération inconnue" };
  const montant = Math.round(Number(p.montantCents));
  if (!(montant > 0) || montant > 10_000_000) return { ok: false, error: "Montant invalide" };
  const commentaire = String(p.commentaire ?? "").trim().slice(0, 200);
  if (op.commentaire && !commentaire) return { ok: false, error: "Commentaire obligatoire pour cette opération" };
  const permis = modesOperation(tenant.settings, op);
  const reglement = p.reglement && permis.includes(p.reglement) && tenant.settings.paymentMethods.includes(p.reglement) ? p.reglement : permis[0] ?? op.mode;
  const c = caissesFor(tenant.settings).find((x) => x.code === p.caisse);
  if (!c) return { ok: false, error: "Caisse inconnue" };
  const day = await db.query.days.findFirst({ where: and(eq(schema.days.tenantId, tenant.id), eq(schema.days.caisseCode, c.code), eq(schema.days.status, "open")) });
  if (!day) return { ok: false, error: "La journée n'est pas ouverte sur cette caisse" };
  await db.insert(schema.operationsCaisse).values({
    tenantId: tenant.id, dayId: day.id, caisseCode: c.code, operation: op.code, label: op.label, sens: op.sens, mode: op.mode, reglement,
    amountCents: montant, commentaire: commentaire || null, userName: user.name,
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "cloture", message: `Opération de caisse : ${op.label} ${op.sens === "sortie" ? "-" : "+"}${(montant / 100).toFixed(2).replace(".", ",")} € (${c.label})` });
  return { ok: true };
}
