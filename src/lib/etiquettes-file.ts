import "server-only";
// Étiquettes générées à chaque réception (GYL 10 déc.) : un lot par réception, gardé en base (table preferences, clé « etiquettes-lot:<n° de réception> »).
import { and, eq, inArray, like } from "drizzle-orm";
import { db, schema } from "@/db";

export type LotEtiquettes = { reception: number; date: string; fournisseur: string; lignes: { id: string; qte: number }[]; imprime?: string };

export const etiquettesReceptionActives = (company: Record<string, unknown> | undefined) => company?.etiquettesReception !== false;
const cle = (n: number) => `etiquettes-lot:${n}`;

/** Ajoute le lot d'étiquettes d'une réception : une étiquette par unité reçue (articles au poids : une seule). */
export async function ajouterLotReception(tenantId: string, reception: number, fournisseur: string, lignes: { productId: string; qty: number }[]) {
  const t = await db.query.tenants.findFirst({ where: eq(schema.tenants.id, tenantId), columns: { settings: true } });
  if (!etiquettesReceptionActives(t?.settings.company as Record<string, unknown> | undefined)) return false;
  const ids = [...new Set(lignes.map((l) => l.productId))];
  if (!ids.length) return false;
  const prods = await db.select({ id: schema.products.id, type: schema.products.type }).from(schema.products).where(and(eq(schema.products.tenantId, tenantId), inArray(schema.products.id, ids)));
  const poids = new Set(prods.filter((p) => p.type === "poids").map((p) => p.id));
  const qte = new Map<string, number>();
  for (const l of lignes) if (l.qty > 0) qte.set(l.productId, Math.min(999, (qte.get(l.productId) ?? 0) + (poids.has(l.productId) ? 1 : Math.ceil(l.qty))));
  const lot: LotEtiquettes = { reception, date: new Date().toISOString(), fournisseur, lignes: [...qte].map(([id, q]) => ({ id, qte: poids.has(id) ? 1 : q })) };
  if (!lot.lignes.length) return false;
  await db.delete(schema.preferences).where(and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, cle(reception))));
  await db.insert(schema.preferences).values({ tenantId, userId: "", cle: cle(reception), valeur: lot });
  return true;
}

/** Lots des réceptions, les plus récents d'abord (imprimés compris si tous = true). */
export async function lotsEtiquettes(tenantId: string, tous = false) {
  const rows = await db.select({ valeur: schema.preferences.valeur }).from(schema.preferences)
    .where(and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), like(schema.preferences.cle, "etiquettes-lot:%")));
  return rows.map((r) => r.valeur as LotEtiquettes).filter((l) => tous || !l.imprime).sort((a, b) => b.reception - a.reception);
}

export async function marquerLotsImprimes(tenantId: string, receptions: number[]) {
  const date = new Date().toISOString();
  for (const n of receptions) {
    const p = await db.query.preferences.findFirst({ where: and(eq(schema.preferences.tenantId, tenantId), eq(schema.preferences.userId, ""), eq(schema.preferences.cle, cle(n))) });
    if (p) await db.update(schema.preferences).set({ valeur: { ...(p.valeur as LotEtiquettes), imprime: date }, updatedAt: new Date() }).where(eq(schema.preferences.id, p.id));
  }
}
