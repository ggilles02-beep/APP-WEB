import "server-only";
import { pool } from "@/db";

/** Propriétaire de l'espace : le plus ancien compte gérant (GYL 12 déc. : « seul moi serai habilité » à maintenir et épurer la base). */
export async function proprietaireId(tenantId: string) {
  const r = await pool.query<{ id: string }>(`select id from users where tenant_id = $1 and role = 'gerant' order by created_at asc, id asc limit 1`, [tenantId]);
  return r.rows[0]?.id ?? null;
}

/** Types du journal d'activité qu'on ne purge jamais (clôtures, ventes, sécurité, sauvegardes : traces à conserver). */
export const JOURNAL_CONSERVE = ["cloture", "vente", "securite", "sauvegarde", "maintenance"];

export type Diagnostic = { cle: string; label: string; n: number; detail?: string }[];

/** Contrôles de cohérence, en lecture seule. */
export async function diagnostic(tenantId: string): Promise<Diagnostic> {
  const q = async (sql: string) => Number((await pool.query<{ n: string }>(sql, [tenantId])).rows[0]?.n ?? 0);
  return [
    { cle: "sans-code", label: "Articles actifs sans code", n: await q(`select count(*) n from products where tenant_id = $1 and active and (sku is null or trim(sku) = '')`) },
    { cle: "doublons", label: "Codes article en double (actifs)", n: await q(`select count(*) n from (select sku from products where tenant_id = $1 and active and sku is not null and trim(sku) <> '' group by sku having count(*) > 1) d`) },
    { cle: "stock-mvt", label: "Stock différent du dernier mouvement", n: await q(`select count(*) n from products p where p.tenant_id = $1 and p.stock is not null and exists (select 1 from stock_movements m where m.product_id = p.id and m.stock_after is not null) and p.stock <> (select min(m.stock_after) from stock_movements m where m.product_id = p.id and m.stock_after is not null and m.created_at = (select max(m2.created_at) from stock_movements m2 where m2.product_id = p.id and m2.stock_after is not null))` ) },
    { cle: "stock-negatif", label: "Articles à stock négatif", n: await q(`select count(*) n from products where tenant_id = $1 and stock is not null and stock < 0`) },
    { cle: "tickets-sans-ligne", label: "Tickets sans aucune ligne", n: await q(`select count(*) n from sales s where s.tenant_id = $1 and not exists (select 1 from sale_lines l where l.sale_id = s.id)`) },
  ];
}

export type ParamsEpuration = { moisJournal: number; joursRapports: number };
export type ApercuEpuration = { journal: number; rapports: number };

export async function apercuEpuration(tenantId: string, p: ParamsEpuration): Promise<ApercuEpuration> {
  const j = await pool.query<{ n: string }>(`select count(*) n from events where tenant_id = $1 and created_at < now() - ($2 || ' months')::interval and seq is null and not (type = any($3))`, [tenantId, String(p.moisJournal), JOURNAL_CONSERVE]);
  const r = await pool.query<{ n: string }>(`select count(*) n from preferences where tenant_id = $1 and cle like 'rapport:%' and (valeur->>'date')::timestamptz < now() - ($2 || ' days')::interval`, [tenantId, String(p.joursRapports)]);
  return { journal: Number(j.rows[0].n), rapports: Number(r.rows[0].n) };
}

export async function epurer(tenantId: string, p: ParamsEpuration, quoi: { journal: boolean; rapports: boolean }) {
  const out = { journal: 0, rapports: 0 };
  if (quoi.journal) out.journal = (await pool.query(`delete from events where tenant_id = $1 and created_at < now() - ($2 || ' months')::interval and seq is null and not (type = any($3))`, [tenantId, String(p.moisJournal), JOURNAL_CONSERVE])).rowCount ?? 0;
  if (quoi.rapports) out.rapports = (await pool.query(`delete from preferences where tenant_id = $1 and cle like 'rapport:%' and (valeur->>'date')::timestamptz < now() - ($2 || ' days')::interval`, [tenantId, String(p.joursRapports)])).rowCount ?? 0;
  return out;
}

/** Taille des plus grosses tables (PostgreSQL). */
export async function taillesTables() {
  const r = await pool.query<{ t: string; o: string; n: string }>(`select c.relname t, pg_total_relation_size(c.oid)::text o, coalesce(s.n_live_tup, 0)::text n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace left join pg_stat_user_tables s on s.relid = c.oid where ns.nspname = 'public' and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 10`);
  return r.rows.map((x) => ({ table: x.t, octets: Number(x.o), lignes: Number(x.n) }));
}
