import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/** Articles « mouvementés » d'un commerce : vendus, commandés, reçus, inventoriés, en mouvement de stock, sur une table ou un rendez-vous. */
export async function articlesMouvementes(tenantId: string): Promise<Map<string, string[]>> {
  const res = await db.execute(sql`
    select sl.product_id::text as id, 'ventes' as src from sale_lines sl join sales s on s.id = sl.sale_id where s.tenant_id = ${tenantId} and sl.product_id is not null
    union select product_id::text, 'mouvements de stock' from stock_movements where tenant_id = ${tenantId}
    union select l->>'productId', 'commandes' from purchase_orders, jsonb_array_elements(lines) l where tenant_id = ${tenantId}
    union select l->>'productId', 'réceptions' from receptions, jsonb_array_elements(lines) l where tenant_id = ${tenantId}
    union select l->>'productId', 'inventaires' from inventories, jsonb_array_elements(lines) l where tenant_id = ${tenantId}
    union select l->>'productId', 'tables' from table_tickets, jsonb_array_elements(lines) l where tenant_id = ${tenantId}
    union select product_id::text, 'rendez-vous' from appointments where tenant_id = ${tenantId} and product_id is not null
  `);
  const m = new Map<string, string[]>();
  for (const r of res.rows as { id: string | null; src: string }[]) {
    if (!r.id) continue;
    const a = m.get(r.id) ?? [];
    a.push(r.src);
    m.set(r.id, a);
  }
  return m;
}
