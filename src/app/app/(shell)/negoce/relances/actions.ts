"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { LIBELLE_RELANCE, NIVEAUX_RELANCE } from "@/lib/abonnements";
import { courrierRelance } from "@/lib/relances-serveur";
import { aujourdhui } from "@/lib/negoce-serveur";
import { refDoc } from "@/lib/negoce";

const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

/** Relance d'une facture impayée au niveau demandé : la relance est tracée, puis le courrier s'ouvre pour l'impression. */
export async function relancerFacture(f: FormData) {
  const { tenant, user, ecrire } = await requireUser();
  const id = str(f, "id"), niveau = Number(str(f, "niveau")), retour = str(f, "retour");
  const back = retour.startsWith("/app/negoce/") ? retour : "/app/negoce/relances";
  if (!ecrire || !NIVEAUX_RELANCE.includes(niveau as 1)) redirect(back);
  const d = await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, id), eq(schema.salesDocs.tenantId, tenant.id)) });
  if (!d || d.type !== "facture" || d.status !== "a_regler") redirect(back);
  const faites = await db.query.relancesFactures.findMany({ where: and(eq(schema.relancesFactures.tenantId, tenant.id), eq(schema.relancesFactures.docId, d.id)) });
  const c = await courrierRelance(tenant, d, niveau, faites.length + 1);
  const [r] = await db.insert(schema.relancesFactures).values({ tenantId: tenant.id, docId: d.id, niveau, date: aujourdhui(), userName: user.name, objet: c.objet, corps: c.corps }).returning({ id: schema.relancesFactures.id });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `${LIBELLE_RELANCE[niveau]} de la facture ${refDoc("facture", d.number)} (${d.customerName})` });
  revalidatePath("/app/negoce", "layout");
  redirect(`/app/negoce/relance?rid=${r.id}&retour=${encodeURIComponent(back)}`);
}
