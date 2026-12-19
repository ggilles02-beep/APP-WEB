import "server-only";
import { createHmac } from "node:crypto";
import { Client } from "pg";
import { sql } from "drizzle-orm";
import { db } from "@/db";

/**
 * Module « Requêtes SQL » (GYL 10 déc. : « je serai le seul habilité, de manière sécurisée »).
 * Garde-fous :
 * - accès réservé aux adresses listées dans la variable d'environnement REQUETES_SQL_EMAILS (réglée sur le serveur,
 *   donc impossible à s'attribuer depuis l'application), avec mot de passe redemandé toutes les 15 minutes ;
 * - exécution sur une connexion à part, avec le rôle restreint caisse_requetes : uniquement les lignes de l'entreprise
 *   (sécurité par ligne de PostgreSQL), pas de création / modification / suppression de table, pas de mots de passe ;
 * - une seule instruction par requête, 15 s maximum, 1 000 lignes affichées au plus ;
 * - lecture seule par défaut ; écriture seulement en mode écriture confirmé, annulée au-delà de 1 000 lignes touchées ;
 * - chaque requête est inscrite au journal des évènements.
 */
export const ROLE = "caisse_requetes";
export const MAX_LIGNES = 1000;
export const MAX_ECRITURE = 1000;
export const DELAI_MS = 15_000;

export function emailsAutorises(): string[] {
  return (process.env.REQUETES_SQL_EMAILS ?? "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
}
export const requetesAutorisees = (u: { email: string; role: string }) => u.role === "gerant" && emailsAutorises().includes(u.email.toLowerCase());

const motDePasseRole = () => createHmac("sha256", process.env.SESSION_SECRET ?? "").update("requetes-sql-v1").digest("base64url");

function urlRestreinte() {
  const u = new URL(process.env.DATABASE_URL ?? "");
  u.username = ROLE;
  u.password = motDePasseRole();
  return u.toString();
}

export async function moduleDisponible(): Promise<boolean> {
  const r = await db.execute(sql`select 1 from pg_roles where rolname = ${ROLE}`);
  return r.rows.length > 0;
}

async function connecter(): Promise<Client> {
  const url = process.env.DATABASE_URL ?? "";
  const opts = {
    connectionString: urlRestreinte(),
    ssl: url.includes("sslmode=require") ? { rejectUnauthorized: false } : undefined,
    statement_timeout: DELAI_MS,
    query_timeout: DELAI_MS + 2000,
    idle_in_transaction_session_timeout: DELAI_MS + 5000,
    application_name: "requetes-sql",
  };
  let c = new Client(opts);
  try {
    await c.connect();
    return c;
  } catch (e) {
    await c.end().catch(() => {});
    // Première utilisation (ou secret changé) : l'application (créatrice du rôle) lui donne son mot de passe.
    if ((e as { code?: string }).code !== "28P01") throw e;
    await db.execute(sql.raw(`ALTER ROLE ${ROLE} PASSWORD '${motDePasseRole().replace(/'/g, "''")}'`));
    c = new Client(opts);
    await c.connect();
    return c;
  }
}

export type Resultat = {
  ok: true; commande: string; colonnes: string[]; lignes: unknown[][]; total: number; tronque: boolean; touchees: number | null; ms: number;
} | { ok: false; erreur: string; ms: number };

/** Exécute une instruction SQL pour une entreprise, en lecture seule ou (mode écriture confirmé) en écriture. */
export async function executer(tenantId: string, texte: string, ecriture: boolean): Promise<Resultat> {
  const t0 = Date.now();
  const q = texte.trim().replace(/;\s*$/, "");
  if (!q) return { ok: false, erreur: "Requête vide", ms: 0 };
  if (q.length > 20_000) return { ok: false, erreur: "Requête trop longue (20 000 caractères au plus)", ms: 0 };
  let c: Client | null = null;
  let pid = 0;
  try {
    c = await connecter();
    pid = (await c.query("select pg_backend_pid() as pid")).rows[0].pid;
    // L'entreprise de cette connexion est fixée par l'application, hors de portée du rôle restreint.
    await db.execute(sql`insert into requetes_connexions (pid, tenant_id) values (${pid}, ${tenantId}) on conflict (pid) do update set tenant_id = excluded.tenant_id, cree_le = now()`);
    await c.query(ecriture ? "begin read write" : "begin read only");
    await c.query("select 1");
    // Protocole étendu (values) : PostgreSQL refuse plusieurs instructions dans un même envoi.
    const r = await c.query({ name: "requete", text: q, values: [], rowMode: "array" });
    const touchees = r.command === "SELECT" ? null : r.rowCount;
    if (ecriture && touchees != null && touchees > MAX_ECRITURE) {
      await c.query("rollback");
      return { ok: false, erreur: `${touchees} lignes touchées : au-delà de ${MAX_ECRITURE}, la modification est annulée par sécurité.`, ms: Date.now() - t0 };
    }
    await c.query(ecriture ? "commit" : "rollback");
    const lignes = (r.rows as unknown[][]) ?? [];
    return {
      ok: true, commande: r.command, colonnes: (r.fields ?? []).map((f) => f.name),
      lignes: lignes.slice(0, MAX_LIGNES), total: lignes.length, tronque: lignes.length > MAX_LIGNES, touchees, ms: Date.now() - t0,
    };
  } catch (e) {
    await c?.query("rollback").catch(() => {});
    const err = e as { message?: string; code?: string };
    const msg = err.code === "57014" ? `Délai dépassé (${DELAI_MS / 1000} s)` : err.code === "42601" && /multiple commands|plusieurs commandes/i.test(err.message ?? "") ? "Une seule instruction par requête" : err.code === "25006" ? "Modification refusée en lecture seule : passe en mode écriture" : err.code === "42501" ? `Accès refusé : ${err.message}` : err.message ?? String(e);
    return { ok: false, erreur: msg, ms: Date.now() - t0 };
  } finally {
    if (pid) await db.execute(sql`delete from requetes_connexions where pid = ${pid}`).catch(() => {});
    await c?.end().catch(() => {});
  }
}

/** Tables et colonnes visibles par le rôle restreint (aide à la saisie). */
export async function structure(): Promise<{ table: string; colonnes: string[] }[]> {
  const r = await db.execute(sql`
    select cl.relname as t, array_agg(a.attname::text order by a.attnum) as cols
    from pg_class cl
    join pg_namespace n on n.oid = cl.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = cl.oid and a.attnum > 0 and not a.attisdropped
    where cl.relkind = 'r' and has_column_privilege(${ROLE}, cl.oid, a.attnum, 'SELECT')
    group by cl.relname order by cl.relname`);
  return (r.rows as { t: string; cols: string[] }[]).map((x) => ({ table: x.t, colonnes: x.cols }));
}
