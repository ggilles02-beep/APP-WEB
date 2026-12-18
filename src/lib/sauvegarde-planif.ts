// Sauvegardes automatiques : passage toutes les 5 minutes (serveur dédié, poste Windows) ou appel externe (/api/sauvegardes-cron).
import { pool } from "@/db";
import { ajouterEvenement } from "@/lib/journal";
import { NOMS_DEST, confSauvegarde, estDue, lancerSauvegarde } from "@/lib/sauvegarde";

// Journal des évènements chaîné (lib/journal.ts, sans « server-only »).
const logEvent = (e: { tenantId: string; type: string; userName: string; message: string }) => ajouterEvenement(e);

let enCours = false;
export async function passageSauvegardes(now = new Date()) {
  if (enCours) return 0;
  enCours = true;
  let n = 0;
  try {
    const rows = (await pool.query<{ id: string; settings: { company?: Record<string, unknown> } }>(
      `select id, settings from tenants where settings->'company'->'sauvegarde'->>'auto' = 'true'`)).rows;
    for (const t of rows) {
      const conf = confSauvegarde(t.settings.company);
      if (!estDue(conf, now)) continue;
      // Échéance prise avant l'envoi : pas de double sauvegarde si un autre passage arrive.
      const pris = await pool.query(
        `update tenants set settings = jsonb_set(settings, '{company,sauvegarde,derniere}', to_jsonb($2::text))
         where id = $1 and coalesce(settings->'company'->'sauvegarde'->>'derniere', '') = $3`,
        [t.id, now.toISOString(), conf.derniere ?? ""]);
      if (!pris.rowCount) continue;
      try {
        const r = await lancerSauvegarde(t.id, conf, "auto", null);
        await logEvent({ tenantId: t.id, type: "sauvegarde", userName: "Automatique", message: `Sauvegarde automatique ${r.fichier} (${r.resultats.map((x) => `${NOMS_DEST[x.dest]} ${x.ok ? "OK" : `échec : ${x.message}`}`).join(", ") || "aucune destination côté serveur"})` });
        n++;
      } catch (e) {
        await logEvent({ tenantId: t.id, type: "sauvegarde", userName: "Automatique", message: `Échec de la sauvegarde automatique : ${(e as Error).message}` });
      }
    }
  } finally {
    enCours = false;
  }
  return n;
}
