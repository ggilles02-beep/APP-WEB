import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { redirect } from "next/navigation";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { NOMS_DEST, type ResultatDest } from "@/lib/sauvegarde";
import { RestaurationForm } from "./RestaurationForm";

const h = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const ORIGINES: Record<string, string> = { manuelle: "Manuelle", auto: "Automatique", "avant-restauration": "Avant restauration", "avant-maintenance": "Avant maintenance" };

/** Restauration (GYL 11 déc.) : rubrique séparée des sauvegardes, vérification et aperçu avant de restaurer. */
export default async function Restauration({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; id?: string }> }) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const sp = await searchParams;
  const rows = (await pool.query<{ id: string; created_at: Date; origine: string; fichier: string; taille: number; destinations: ResultatDest[]; chiffree: boolean; restauree_le: Date | null }>(
    `select id, created_at, origine, fichier, taille, destinations, chiffree, restauree_le from sauvegardes where tenant_id = $1 order by created_at desc limit 200`, [tenant.id])).rows
    .filter((r) => r.destinations.some((d) => d.ok && !d.supprimee && ["serveur", "s3", "webdav"].includes(d.dest)));
  const journal = (await pool.query<{ created_at: Date; user_name: string; message: string }>(
    `select created_at, user_name, message from events where tenant_id = $1 and type = 'restauration' order by created_at desc limit 30`, [tenant.id])).rows;
  return (
    <>
      <h1>Restauration</h1>
      {sp.ok && <p className="ok" role="status">Restauration terminée : l&apos;état précédent a été sauvegardé juste avant.</p>}
      {sp.err && <p className="error" role="alert">{sp.err}</p>}
      <RestaurationForm
        choisi={sp.id ?? ""}
        rows={rows.map((r) => ({
          id: r.id, date: h(r.created_at), origine: ORIGINES[r.origine] ?? r.origine, fichier: r.fichier, taille: r.taille, chiffree: r.chiffree,
          restauree: r.restauree_le ? h(r.restauree_le) : "",
          destinations: r.destinations.filter((d) => d.ok && !d.supprimee).map((d) => NOMS_DEST[d.dest] ?? d.dest).join(", "),
        }))}
      />
      <h2 className="sv-titre">Journal des restaurations</h2>
      <div className="grille-scroll sv-histo">
        <table className="list">
          <thead><tr><th>Date</th><th>Par</th><th>Évènement</th></tr></thead>
          <tbody>
            {journal.map((j, i) => <tr key={i}><td>{h(j.created_at)}</td><td>{j.user_name}</td><td className="rt-msg">{j.message}</td></tr>)}
            {!journal.length && <tr><td colSpan={3} className="muted">Aucune restauration.</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="muted" style={{ fontSize: ".78rem" }}><Link href="/app/parametres/sauvegardes">‹ Sauvegardes</Link></p>
    </>
  );
}
