import "server-only";
import { and, asc, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/db";

type Inv = typeof schema.inventories.$inferSelect;
const pad = (n: number) => String(n).padStart(5, "0");

/** Mouvements d'écart générés à la validation de cet inventaire (type « inventaire », note « Inventaire I… »), hors annulations. */
export async function mouvementsDeValidation(tenantId: string, inv: Inv) {
  if (!inv.validatedAt || !inv.lines.length) return [];
  const debut = new Date(inv.validatedAt.getTime() - 2000);
  const rows = await db.select().from(schema.stockMovements).where(and(
    eq(schema.stockMovements.tenantId, tenantId), eq(schema.stockMovements.type, "inventaire"), gte(schema.stockMovements.createdAt, debut),
    inArray(schema.stockMovements.productId, inv.lines.map((l) => l.productId)),
  )).orderBy(asc(schema.stockMovements.createdAt));
  const pref = `Inventaire I${pad(inv.number)}`;
  return rows.filter((m) => (m.note ?? "").startsWith(pref));
}

/** Autres mouvements des articles de l'inventaire depuis sa validation (ventes, réceptions, transferts…) : à signaler avant de dévalider. */
export async function mouvementsDepuisValidation(tenantId: string, inv: Inv) {
  if (!inv.validatedAt || !inv.lines.length) return { n: 0, articles: 0 };
  const propres = new Set((await mouvementsDeValidation(tenantId, inv)).map((m) => m.id));
  const rows = await db.select({ id: schema.stockMovements.id, p: schema.stockMovements.productId }).from(schema.stockMovements).where(and(
    eq(schema.stockMovements.tenantId, tenantId), gte(schema.stockMovements.createdAt, inv.validatedAt), inArray(schema.stockMovements.productId, inv.lines.map((l) => l.productId)),
  ));
  const autres = rows.filter((r) => !propres.has(r.id));
  return { n: autres.length, articles: new Set(autres.map((r) => r.p)).size };
}
