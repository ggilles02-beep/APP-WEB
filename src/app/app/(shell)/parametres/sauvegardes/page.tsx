import { redirect } from "next/navigation";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { NOMS_DEST, confSauvegarde, derniereEcheance, dossierLibre, dossierServeur, serveurDisponible, type ResultatDest } from "@/lib/sauvegarde";
import { enregistrerSauvegarde, restaurerHistorique, sauvegarderMaintenant } from "./actions";
import { SauvegardesForm } from "./SauvegardesForm";

const h = (d: Date) => d.toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const taille = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const ORIGINES: Record<string, string> = { manuelle: "Manuelle", auto: "Automatique", "avant-restauration": "Avant restauration" };
const OK: Record<string, string> = { reglages: "Réglages enregistrés.", faite: "Sauvegarde faite.", restauree: "Restauration terminée : l'état précédent a été sauvegardé avant." };

export default async function Sauvegardes({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const sp = await searchParams;
  const conf = confSauvegarde(tenant.settings.company);
  const rows = (await pool.query<{ id: string; created_at: Date; origine: string; fichier: string; taille: number; destinations: ResultatDest[]; user_name: string | null; restauree_le: Date | null }>(
    `select id, created_at, origine, fichier, taille, destinations, user_name, restauree_le from sauvegardes where tenant_id = $1 order by created_at desc limit 100`, [tenant.id])).rows;
  const prochaine = conf.auto ? new Date(derniereEcheance(conf, new Date(Date.now() + ({ "6h": 6, "12h": 12, jour: 24, semaine: 168 }[conf.frequence]) * 3600e3)).getTime()) : null;

  return (
    <>
      <h1>Sauvegardes</h1>
      {sp.ok && <p className="ok" role="status">{OK[sp.ok] ?? "Fait."}</p>}
      {sp.err && <p className="error" role="alert">{sp.err}</p>}
      <div className="sv-haut">
        <form action={sauvegarderMaintenant}><button className="btn btn-primary btn-sm" id="sv-maintenant">Sauvegarder maintenant</button></form>
        <a className="btn btn-sm" href="/app/sauvegardes/export" id="sv-telecharger">Télécharger une sauvegarde</a>
        <span className="muted sv-etat">{conf.auto ? `Automatique : ${{ "6h": "toutes les 6 h", "12h": "toutes les 12 h", jour: "chaque jour", semaine: "chaque semaine" }[conf.frequence]} à ${conf.heure}${prochaine ? ` · prochaine vers ${h(prochaine)}` : ""}` : "Sauvegarde automatique désactivée"}{conf.derniere ? ` · dernière automatique ${h(new Date(conf.derniere))}` : ""}</span>
      </div>
      <SauvegardesForm
        action={enregistrerSauvegarde}
        conf={{ ...conf, s3: { ...conf.s3, secret: conf.s3.secret ? "•" : "" }, webdav: { ...conf.webdav, motDePasse: conf.webdav.motDePasse ? "•" : "" } }}
        serveur={{ disponible: serveurDisponible(), libre: dossierLibre(), chemin: dossierServeur(tenant.id, conf) }}
      />
      <h2 className="sv-titre">Historique</h2>
      <div className="grille-scroll sv-histo">
        <table className="list">
          <thead><tr><th>Date</th><th>Origine</th><th>Fichier</th><th className="r">Taille</th><th>Destinations</th><th>Par</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const dispo = r.destinations.some((d) => d.ok && !d.supprimee && d.dest !== ("poste" as never) && d.dest !== ("telechargement" as never));
              return (
                <tr key={r.id} data-origine={r.origine}>
                  <td>{h(r.created_at)}</td>
                  <td>{ORIGINES[r.origine] ?? r.origine}{r.restauree_le && <small className="badge" style={{ marginLeft: ".3rem" }}>restaurée le {h(r.restauree_le)}</small>}</td>
                  <td className="muted">{r.fichier}</td>
                  <td className="r">{taille(r.taille)}</td>
                  <td>{r.destinations.length ? r.destinations.map((d, i) => <span key={i} className={`sv-dest ${d.ok ? (d.supprimee ? "sup" : "ok") : "ko"}`} title={d.message ?? (d.supprimee ? "Supprimée (copies conservées dépassées)" : "")}>{NOMS_DEST[d.dest as keyof typeof NOMS_DEST] ?? d.dest}{d.ok ? (d.supprimee ? " (effacée)" : " ✓") : " ✗"}</span>) : <span className="muted">Aucune destination</span>}</td>
                  <td>{r.user_name ?? "Automatique"}</td>
                  <td className="sv-actions">
                    {dispo && <a className="btn btn-sm" href={`/app/sauvegardes/fichier?id=${r.id}`}>Télécharger</a>}
                    {dispo && (
                      <details className="sv-resto">
                        <summary className="btn btn-sm">Restaurer</summary>
                        <form action={restaurerHistorique} className="sv-confirme">
                          <input type="hidden" name="id" value={r.id} />
                          <span>Toutes les données actuelles seront remplacées par celles du {h(r.created_at)}. Tape RESTAURER :</span>
                          <input name="confirmation" autoComplete="off" required />
                          <button className="btn btn-sm btn-danger">Restaurer</button>
                        </form>
                      </details>
                    )}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="muted">Aucune sauvegarde pour l&apos;instant.</td></tr>}
          </tbody>
        </table>
      </div>
      <form className="sv-fichier" method="post" action="/app/sauvegardes/restaurer" encType="multipart/form-data">
        <b>Restaurer depuis un fichier</b>
        <input type="file" name="fichier" accept=".gz,.json,application/gzip" required />
        <span className="muted">Tape RESTAURER :</span>
        <input name="confirmation" autoComplete="off" required style={{ width: "8rem" }} />
        <button className="btn btn-sm btn-danger">Restaurer</button>
      </form>
    </>
  );
}
