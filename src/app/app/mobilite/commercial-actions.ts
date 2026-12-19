"use server";

import { nomCommercial } from "@/lib/vendeurs";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { remiseMaxDe } from "@/lib/droits";
import { logEvent } from "@/lib/events";
import { lireGenerales } from "@/lib/conditions";
import { creerDoc } from "@/lib/negoce-serveur";
import { naturesActives, refDoc, type TypeDoc } from "@/lib/negoce";

async function ctx() {
  const c = await requireUser();
  if (!c.tenant.settings.modules.mobilite || c.tenant.metier === "restauration") throw new Error("Module Mobilité commerciaux inactif");
  return c;
}

export type FicheClient = { duCents: number; maxCents: number; pieces: { id: string; ref: string; type: string; date: string; ttcCents: number; statut: string }[] };

/** Fiche rapide d'un client chez qui on se trouve : encours dû, plafond, dernières pièces. */
export async function ficheClient(customerId: string): Promise<FicheClient> {
  const { tenant } = await ctx();
  const where = and(eq(schema.salesDocs.tenantId, tenant.id), eq(schema.salesDocs.customerId, customerId));
  const [du] = await db.select({ t: sql<number>`coalesce(sum(${schema.salesDocs.totalTtcCents}), 0)::int` }).from(schema.salesDocs).where(and(where, eq(schema.salesDocs.type, "facture"), eq(schema.salesDocs.status, "a_regler")));
  const dern = await db.query.salesDocs.findMany({ where, orderBy: desc(schema.salesDocs.createdAt), limit: 6 });
  return {
    duCents: du?.t ?? 0,
    maxCents: lireGenerales(tenant.settings)[customerId]?.encoursCents ?? 0,
    pieces: dern.map((d) => ({ id: d.id, ref: refDoc(d.type as TypeDoc, d.number), type: d.type, date: d.date, ttcCents: d.totalTtcCents, statut: d.status })),
  };
}

/** Prise de commande ou devis chez le client : crée la pièce dans le circuit négoce existant (numérotation, acompte, facture ensuite). */
export async function creerPieceTablette(p: { type: "devis" | "commande"; customerId: string; note?: string; lines: { productId: string; qty: number; remisePct: number }[] }): Promise<{ ok: true; id: string; ref: string } | { ok: false; error: string }> {
  const { user, tenant, d, ecrire } = await ctx();
  if (!ecrire) return { ok: false, error: "Droit de saisie manquant" };
  if (p.type !== "devis" && p.type !== "commande") return { ok: false, error: "Type inconnu" };
  if (!naturesActives(tenant.settings.company).includes(p.type)) return { ok: false, error: `La pièce « ${p.type} » n'est pas activée (Administration > Gestion commerciale)` };
  const client = await db.query.customers.findFirst({ where: and(eq(schema.customers.id, p.customerId), eq(schema.customers.tenantId, tenant.id)) });
  if (!client) return { ok: false, error: "Choisis un client" };
  const max = remiseMaxDe(d);
  const brutes = (p.lines ?? []).filter((l) => l.productId && Number(l.qty) > 0);
  if (!brutes.length) return { ok: false, error: "Le panier est vide" };
  if (brutes.some((l) => Number(l.remisePct) > max)) return { ok: false, error: `Remise limitée à ${max} % pour ton profil` };
  const prods = await db.query.products.findMany({ where: eq(schema.products.tenantId, tenant.id) });
  const byId = new Map(prods.map((x) => [x.id, x]));
  const lines = brutes.flatMap((l) => {
    const pr = byId.get(l.productId);
    if (!pr) return [];
    return [{ productId: pr.id, name: pr.name, sku: pr.sku, qty: Math.round(Number(l.qty) * 1000) / 1000, priceCents: Math.round(pr.priceCents / (1 + pr.vatRate / 10000)), vatRate: pr.vatRate, remisePct: Math.max(0, Math.min(100, Number(l.remisePct) || 0)) }];
  });
  if (!lines.length) return { ok: false, error: "Articles introuvables" };
  const doc = await creerDoc({ tenantId: tenant.id, user, type: p.type, customerId: client.id, customerName: client.name, lines, stock: false, note: (p.note ?? "").slice(0, 500) || null, infos: { commercial: await nomCommercial(tenant.id, user) } });
  const ref = refDoc(p.type, doc.number);
  await logEvent({ tenantId: tenant.id, userId: user.id, userName: user.name, type: "mobilite", message: `${ref} pris sur tablette chez ${client.name}` });
  return { ok: true, id: doc.id, ref };
}
