"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { logEvent } from "@/lib/events";
import { aujourdhui } from "@/lib/negoce-serveur";
import { refDoc } from "@/lib/negoce";

const PAGE = "/app/negoce/expeditions";
const str = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
const dat = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

async function droit() {
  const ctx = await requireUser();
  if (!ctx.ecrire) redirect(`${PAGE}?lecture=1`);
  return ctx;
}

/** Prépare l'expédition d'une livraison négoce (ou d'une expédition libre pour un client). */
export async function creerExpedition(f: FormData) {
  const { tenant, user } = await droit();
  const docId = str(f, "docId");
  const doc = docId ? await db.query.salesDocs.findFirst({ where: and(eq(schema.salesDocs.id, docId), eq(schema.salesDocs.tenantId, tenant.id)) }) : undefined;
  const customerId = doc?.customerId ?? (str(f, "customerId") || null);
  const client = !doc && customerId ? await db.query.customers.findFirst({ where: and(eq(schema.customers.id, customerId), eq(schema.customers.tenantId, tenant.id)), columns: { name: true } }) : undefined;
  const nom = doc?.customerName ?? client?.name;
  if (!nom) redirect(`${PAGE}?err=client`);
  const [m] = await db.select({ n: sql<number>`coalesce(max(${schema.expeditions.number}), 0)::int` }).from(schema.expeditions).where(eq(schema.expeditions.tenantId, tenant.id));
  const number = (m?.n ?? 0) + 1;
  await db.insert(schema.expeditions).values({
    tenantId: tenant.id, number, docId: doc?.id ?? null, customerId, customerName: nom, transporteur: str(f, "transporteur").slice(0, 80),
    colis: Math.min(999, Math.max(1, Math.round(Number(str(f, "colis"))) || 1)), poidsKg: str(f, "poids").slice(0, 20), datePrevue: dat(str(f, "datePrevue")) ?? aujourdhui(),
    note: doc ? `Livraison ${refDoc(doc.type, doc.number)}` : str(f, "note").slice(0, 200), createdBy: user.name,
  });
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "parametres", message: `Expédition EX${String(number).padStart(5, "0")} préparée pour ${nom}` });
  revalidatePath(PAGE); redirect(`${PAGE}?ok=1`);
}

export async function changerExpedition(f: FormData) {
  const { tenant } = await droit();
  const id = str(f, "id"), action = str(f, "action"), j = aujourdhui();
  const e = await db.query.expeditions.findFirst({ where: and(eq(schema.expeditions.id, id), eq(schema.expeditions.tenantId, tenant.id)) });
  if (!e) redirect(PAGE);
  if (action === "expedier" && e.statut === "a_preparer") await db.update(schema.expeditions).set({ statut: "expediee", dateExpedition: j, suivi: str(f, "suivi").slice(0, 80) || e.suivi }).where(eq(schema.expeditions.id, id));
  else if (action === "livrer" && e.statut === "expediee") await db.update(schema.expeditions).set({ statut: "livree", dateLivraison: j }).where(eq(schema.expeditions.id, id));
  else if (action === "supprimer" && e.statut === "a_preparer") await db.delete(schema.expeditions).where(eq(schema.expeditions.id, id));
  revalidatePath(PAGE); redirect(PAGE);
}
