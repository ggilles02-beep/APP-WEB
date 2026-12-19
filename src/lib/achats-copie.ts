// Lignes d'une pièce d'achat, quelle que soit sa nature, pour la copier vers une autre nature (GYL 11 déc. :
// « une commande en réception, une annonce de livraison en commande »).
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { ref } from "./achats";
import { refPieceFf } from "./factures-fournisseurs";

export const NATURES_ACHAT = ["commande", "annonce", "reception", "facture", "retour", "avoir_stock", "avoir"] as const;
export type NatureAchat = (typeof NATURES_ACHAT)[number];
export const estNatureAchat = (v: unknown): v is NatureAchat => NATURES_ACHAT.includes(v as NatureAchat);
export type LigneCopie = { productId: string; name: string; qty: number; unitCostCents: number | null; ecoCents?: number };

export async function sourceAchat(tenantId: string, type: string, id: string): Promise<{ supplier: string; label: string; lines: LigneCopie[]; infos?: unknown } | null> {
  let s: { supplier: string; label: string; lines: LigneCopie[]; infos?: unknown } | null = null;
  if (type === "commande") {
    const o = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, tenantId)) });
    if (o) s = { supplier: o.supplier, label: ref("C", o.number), lines: o.lines, infos: o.infos };
  } else if (type === "annonce") {
    const a = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, id), eq(schema.annonces.tenantId, tenantId)) });
    if (a) s = { supplier: a.supplier, label: `AL${String(a.number).padStart(5, "0")}`, lines: a.lines, infos: a.infos };
  } else if (type === "reception") {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, tenantId)) });
    if (r) s = { supplier: r.supplier, label: ref("R", r.number), lines: r.lines, infos: r.infos };
  } else if (type === "facture" || type === "retour" || type === "avoir" || type === "avoir_stock") {
    const x = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, id), eq(schema.facturesFournisseurs.tenantId, tenantId)) });
    if (x) s = { supplier: x.supplier, label: refPieceFf(x.type, x.number), lines: x.lines, infos: x.infos };
  }
  if (!s) return null;
  // Articles supprimés depuis : écartés. Lignes simplifiées (quantité, prix d'achat, éco-participation).
  const ids = [...new Set(s.lines.map((l) => l.productId).filter(Boolean))];
  const exist = ids.length ? await db.query.products.findMany({ where: and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)), columns: { id: true } }) : [];
  const ok = new Set(exist.map((p) => p.id));
  s.lines = s.lines.filter((l) => ok.has(l.productId)).map((l) => ({ productId: l.productId, name: l.name, qty: l.qty, unitCostCents: l.unitCostCents ?? null, ...(l.ecoCents ? { ecoCents: l.ecoCents } : {}) }));
  return s;
}
