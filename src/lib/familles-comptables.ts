import { and, asc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export type FamilleCompta = typeof schema.famillesComptables.$inferSelect;

export async function famillesComptables(tenantId: string, seulementActives = false) {
  const rows = await db.select().from(schema.famillesComptables)
    .where(seulementActives ? and(eq(schema.famillesComptables.tenantId, tenantId), eq(schema.famillesComptables.active, true)) : eq(schema.famillesComptables.tenantId, tenantId))
    .orderBy(asc(schema.famillesComptables.code));
  return rows;
}

/** Nombre d'articles rattachés à chaque famille comptable (par code). */
export async function usageFamillesComptables(tenantId: string) {
  const r = await db.select({ code: sql<string>`${schema.products.profile}->>'familleComptable'`, n: sql<number>`count(*)::int` })
    .from(schema.products).where(and(eq(schema.products.tenantId, tenantId), sql`coalesce(${schema.products.profile}->>'familleComptable','') <> ''`))
    .groupBy(sql`${schema.products.profile}->>'familleComptable'`);
  return new Map(r.map((x) => [x.code, x.n]));
}
