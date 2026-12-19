import { FUSEAU } from "@/lib/fuseau";
import { FUSEAU_SQL } from "@/lib/fuseau-sql";
import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";

export type EncFilters = { from: string; to: string; method: string };

/** Date du jour à Paris au format AAAA-MM-JJ. */
export function todayParis() {
  return new Date().toLocaleDateString("fr-CA", { timeZone: FUSEAU });
}

export function readFilters(sp: Record<string, string | undefined>): EncFilters {
  const valid = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined);
  const from = valid(sp.du) ?? todayParis();
  const to = valid(sp.au) ?? from;
  return { from, to: to < from ? from : to, method: sp.moyen ?? "" };
}

/** Liste des encaissements (un paiement = une ligne) sur une période, heure du logiciel (lib/fuseau.ts). */
export async function listEncaissements(tenantId: string, f: EncFilters) {
  const s = schema.sales;
  const p = schema.payments;
  const conds = [
    eq(s.tenantId, tenantId),
    sql`${s.createdAt} >= (${f.from}::date)::timestamp AT TIME ZONE ${FUSEAU_SQL}`,
    sql`${s.createdAt} < ((${f.to}::date + 1))::timestamp AT TIME ZONE ${FUSEAU_SQL}`,
  ];
  if (f.method) conds.push(eq(p.method, f.method));
  return db
    .select({
      id: p.id,
      saleId: s.id,
      number: s.number,
      createdAt: s.createdAt,
      method: p.method,
      amount: p.amountCents,
      saleTotal: s.totalCents,
      caisse: s.caisse,
      closed: sql<boolean>`${s.closureId} is not null`,
      seller: schema.users.name,
      customer: schema.customers.name,
      extra: s.extra,
    })
    .from(p)
    .innerJoin(s, eq(s.id, p.saleId))
    .leftJoin(schema.users, eq(schema.users.id, s.userId))
    .leftJoin(schema.customers, eq(schema.customers.id, s.customerId))
    .where(and(...conds))
    .orderBy(desc(s.createdAt));
}
