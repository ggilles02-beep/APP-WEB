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
      productId: l.productId,
      code: schema.products.sku,
      variant: schema.products.variant,
      caisses: sql<string>`coalesce(string_agg(distinct coalesce(${schema.days.caisseCode}, ${s.caisse}), ', '), '')`,
      vendeurs: sql<string>`coalesce(string_agg(distinct ${schema.users.name}, ', '), '')`,
      category: schema.categories.name,
      qty: sql<number>`sum(${l.quantity})::float`,
      total: sql<number>`sum(${l.totalCents})::int`,
      discount: sql<number>`sum(${l.discountCents})::int`,
      vatRate: l.vatRate,
      tickets: sql<number>`count(distinct ${s.id})::int`,
    })
    .from(l)
    .innerJoin(s, eq(s.id, l.saleId))
    .leftJoin(schema.days, eq(schema.days.id, s.dayId))
    .leftJoin(schema.users, eq(schema.users.id, s.userId))
    .leftJoin(schema.products, eq(schema.products.id, l.productId))
    .leftJoin(schema.categories, eq(schema.categories.id, schema.products.categoryId))
    .where(and(eq(s.tenantId, tenantId), betweenDays(s.createdAt, f.from, f.to), ...(saleIds ? [saleIds.length ? inArray(s.id, saleIds) : sql`false`] : [])))
    .groupBy(l.label, l.productId, schema.products.sku, schema.products.variant, schema.categories.name, l.vatRate)
    .orderBy(desc(sql`sum(${l.totalCents})`));
  return rows.map((r) => ({ ...r, ht: Math.round(r.total / (1 + r.vatRate / 10000)) }));
}
