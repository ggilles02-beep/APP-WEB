import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { betweenDays } from "./periode";
import type { EncFilters } from "./encaissements";

/** Articles vendus sur une période (annulations déduites). */
/** `saleIds` : tickets retenus (établissements choisis) ; null = tous. */
export async function articlesVendus(tenantId: string, f: EncFilters, saleIds: string[] | null = null) {
  const s = schema.sales;
  const l = schema.saleLines;
  const rows = await db
    .select({
      label: l.label,
      category: schema.categories.name,
      qty: sql<number>`sum(${l.quantity})::float`,
      total: sql<number>`sum(${l.totalCents})::int`,
      discount: sql<number>`sum(${l.discountCents})::int`,
      vatRate: l.vatRate,
      tickets: sql<number>`count(distinct ${s.id})::int`,
    })
    .from(l)
    .innerJoin(s, eq(s.id, l.saleId))
    .leftJoin(schema.products, eq(schema.products.id, l.productId))
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(s.tenantId, tenantId), betweenDays(s.createdAt, f.from, f.to), ...(saleIds ? [saleIds.length ? inArray(s.id, saleIds) : sql`false`] : [])))
    .groupBy(l.label, schema.categories.name, l.vatRate)
    .orderBy(desc(sql`sum(${l.totalCents})`));
  return rows.map((r) => ({ ...r, ht: Math.round(r.total / (1 + r.vatRate / 10000)) }));
}
