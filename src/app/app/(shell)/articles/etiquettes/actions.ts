"use server";
import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { marquerLotsImprimes } from "@/lib/etiquettes-file";

/** Lots d'étiquettes de réception imprimés : ils sortent de la liste « Étiquettes des réceptions ». */
export async function marquerImprimes(receptions: number[]) {
  const { tenant } = await requireManager();
  await marquerLotsImprimes(tenant.id, receptions.filter((n) => Number.isInteger(n) && n > 0).slice(0, 200));
}

export type TypePieceEtq = "reception" | "commande" | "annonce" | "facture" | "transfert";

/** Étiquettes d'une pièce (GYL 10 déc.) : ses articles, avec la quantité de la pièce (1 étiquette par ligne pour un article au poids). */
export async function lignesPiece(type: TypePieceEtq, id: string): Promise<{ id: string; qte: number }[]> {
  const { tenant } = await requireManager();
  const T = tenant.id;
  let lignes: { productId: string; q: number }[] = [];
  if (type === "reception") {
    const r = await db.query.receptions.findFirst({ where: and(eq(schema.receptions.id, id), eq(schema.receptions.tenantId, T)) });
    lignes = (r?.lines ?? []).map((l) => ({ productId: l.productId, q: l.qty }));
  } else if (type === "commande") {
    const r = await db.query.purchaseOrders.findFirst({ where: and(eq(schema.purchaseOrders.id, id), eq(schema.purchaseOrders.tenantId, T)) });
    lignes = (r?.lines ?? []).map((l) => ({ productId: l.productId, q: l.qty }));
  } else if (type === "annonce") {
    const r = await db.query.annonces.findFirst({ where: and(eq(schema.annonces.id, id), eq(schema.annonces.tenantId, T)) });
    lignes = (r?.lines ?? []).map((l) => ({ productId: l.productId, q: l.qty }));
  } else if (type === "facture") {
    const r = await db.query.facturesFournisseurs.findFirst({ where: and(eq(schema.facturesFournisseurs.id, id), eq(schema.facturesFournisseurs.tenantId, T)) });
    lignes = (r?.lines ?? []).map((l) => ({ productId: l.productId, q: l.qty }));
  } else if (type === "transfert") {
    const r = await db.query.transferts.findFirst({ where: and(eq(schema.transferts.id, id), eq(schema.transferts.tenantId, T)) });
    const recu = r && (r.status === "recu" || r.status === "ecart");
    lignes = (r?.lines ?? []).map((l) => ({ productId: l.productId, q: recu ? l.recu ?? l.qty : l.qty }));
  }
  lignes = lignes.filter((l) => l.productId && l.q > 0);
  if (!lignes.length) return [];
  const prods = await db.query.products.findMany({ where: and(eq(schema.products.tenantId, T), inArray(schema.products.id, [...new Set(lignes.map((l) => l.productId))])), columns: { id: true, type: true } });
  const poids = new Set(prods.filter((p) => p.type === "poids").map((p) => p.id));
  const q = new Map<string, number>();
  for (const l of lignes) q.set(l.productId, (q.get(l.productId) ?? 0) + (poids.has(l.productId) ? 1 : Math.ceil(Math.abs(l.q))));
  return [...q].map(([pid, n]) => ({ id: pid, qte: Math.min(999, n) }));
}
