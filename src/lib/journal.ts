// Journal des évènements chaîné (NF525) : chaque évènement porte un numéro de séquence par commerce et une empreinte liée à celle du précédent.
// Sans "server-only" : utilisé aussi par la planification des sauvegardes (hors rendu). Les évènements d'avant le 18 déc. 2026 n'ont pas d'empreinte.
import { createHash } from "node:crypto";
import { pool } from "@/db";

export type EvenementJournal = { tenantId: string; userId?: string | null; userName?: string; type: string; message: string };

export const corpsEvenement = (p: { prev: string; tenantId: string; seq: number; type: string; userId: string | null; userName: string; message: string; at: string }) => JSON.stringify(p);

/** Ajoute un évènement chaîné. En cas d'erreur sur la chaîne, l'évènement est quand même gardé (sans empreinte) : le contrôle le signale. */
export async function ajouterEvenement(e: EvenementJournal) {
  const message = e.message.slice(0, 500), userName = e.userName ?? "", userId = e.userId ?? null;
  const c = await pool.connect();
  try {
    await c.query("begin");
    const r = await c.query<{ last_number: number; last_hash: string }>(
      `insert into journal_chaine (tenant_id, last_number, last_hash) values ($1, 1, '')
       on conflict (tenant_id) do update set last_number = journal_chaine.last_number + 1 returning last_number, last_hash`, [e.tenantId]);
    const { last_number: seq, last_hash: prev } = r.rows[0];
    const at = new Date();
    const hash = createHash("sha256").update(corpsEvenement({ prev, tenantId: e.tenantId, seq, type: e.type, userId, userName, message, at: at.toISOString() })).digest("hex");
    await c.query(`insert into events (tenant_id, user_id, user_name, type, message, created_at, seq, prev_hash, hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [e.tenantId, userId, userName, e.type, message, at, seq, prev, hash]);
    await c.query(`update journal_chaine set last_hash = $2 where tenant_id = $1`, [e.tenantId, hash]);
    await c.query("commit");
  } catch (err) {
    await c.query("rollback").catch(() => {});
    console.error("Journal des évènements (chaîne) :", err);
    await pool.query(`insert into events (tenant_id, user_id, user_name, type, message) values ($1,$2,$3,$4,$5)`, [e.tenantId, userId, userName, e.type, message]).catch(() => {});
  } finally {
    c.release();
  }
}
