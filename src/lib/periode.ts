import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";

/** Condition SQL « entre le jour du et le jour au inclus », en heure de Paris. */
export function betweenDays(col: PgColumn, from: string, to: string): SQL {
  return sql`${col} >= (${from}::date)::timestamp AT TIME ZONE 'Europe/Paris' AND ${col} < ((${to}::date + 1))::timestamp AT TIME ZONE 'Europe/Paris'`;
}
