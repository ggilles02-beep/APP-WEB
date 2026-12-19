import { FUSEAU } from "@/lib/fuseau";
import { redirect } from "next/navigation";
import { pool } from "@/db";
import { requireUser } from "@/lib/auth";
import { NOMS_DEST, confSauvegarde, derniereEcheance, dossierLibre, dossierServeur, serveurDisponible, type ResultatDest } from "@/lib/sauvegarde";
import Link from "next/link";
import { enregistrerSauvegarde, reglerChiffrement, sauvegarderMaintenant } from "./actions";
import { SauvegardesForm } from "./SauvegardesForm";

const h = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const taille = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);
const ORIGINES: Record<string, string> = { manuelle: "Manuelle", auto: "Automatique", "avant-restauration": "Avant restauration", "avant-maintenance": "Avant maintenance" };
const OK: Record<string, string> = { reglages: "Réglages enregistrés.", faite: "Sauvegarde faite.", chiffre: "Chiffrement des sauvegardes activé. Garde la phrase secrète en lieu sûr.", dechiffre: "Chiffrement désactivé : les prochaines sauvegardes ne seront pas chiffrées." };
const Mdp = () => <input type="password" name="motDePasse" placeholder="Ton mot de passe" aria-label="Ton mot de passe" autoComplete="current-password" required className="sv-mdp" />;

export default async function Sauvegardes({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { user, tenant } = await requireUser();
  if (user.role !== "gerant") redirect("/app?refus=1");
  const sp = await searchParams;
  const conf = confSauvegarde(tenant.settings.company);
  const rows = (await pool.query<{ id: string; created_at: Date; origine: string; fichier: string; taille: number; destinations: ResultatDest[]; user_name: string | null; restauree_le: Date | null; chiffree: boolean }>(
    `select id, created_at, origine, fichier, taille, destinations, user_name, restauree_le, chiffree from sauvegardes where tenant_id = $1 order by created_at desc limit 100`, [tenant.id])).rows;
  const prochaine = conf.auto ? new Date(derniereEcheance(conf, new Date(Date.now() + ({ "6h": 6, "12h": 12, jour: 24, semaine: 168 }[conf.frequence]) * 3600e3)).getTime()) : null;

  return (
    <>
      <h1>Sauvegardes</h1>
      {sp.ok && <p className="ok" role="status">{OK[sp.ok] ?? "Fait."}</p>}
      {sp.err && <p className="error" role="alert">{sp.err}</p>}
      <div className="sv-haut">
        <form action={sauvegarderMaintenant}><button className="btn btn-primary btn-sm" id="sv-maintenant">Sauvegarder maintenant</button></form>
        <form method="post" action="/app/sauvegardes/export" className="sv-dl"><Mdp /><button className="btn btn-sm" id="sv-telecharger">Télécharger une sauvegarde</button></form>
        <Link className="btn btn-sm" href="/app/parametres/restauration">Restauration ›</Link>
        <span className="muted sv-etat">{conf.auto ? `Automatique : ${{ "6h": "toutes les 6 h", "12h": "toutes les 12 h", jour: "chaque jour", semaine: "chaque semaine" }[conf.frequence]} à ${conf.heure}${prochaine ? ` · prochaine vers ${h(prochaine)}` : ""}` : "Sauvegarde automatique désactivée"}{conf.derniere ? ` · dernière automatique ${h(new Date(conf.derniere))}` : ""}</span>
      </div>
      <SauvegardesForm
        action={enregistrerSauvegarde}
        conf={{ ...conf, s3: { ...conf.s3, secret: conf.s3.secret ? "•" : "" }, webdav: { ...conf.webdav, motDePasse: conf.webdav.motDePasse ? "•" : "" } }}
        chiffre={conf.chiffrement.actif}
        serveur={{ disponible: serveurDisponible(), libre: dossierLibre(), chemin: dossierServeur(tenant.id, conf) }}
      />
      <fieldset className="sv-bloc sv-chiffrement" id="chiffrement">
        <legend>Chiffrement des fichiers {conf.chiffrement.actif ? <span className="sv-dest ok">actif{conf.chiffrement.depuis ? ` depuis le ${h(new Date(conf.chiffrement.depuis))}` : ""}</span> : <span className="sv-dest ko">inactif</span>}</legend>
        <span className="muted sv-info">AES-256-GCM, clé tirée de ta phrase secrète (scrypt), sel et vecteur neufs à chaque fichier. Sans la phrase secrète, une sauvegarde chiffrée est irrécupérable : personne ne peut la retrouver.</span>
        {conf.chiffrement.actif ? (
          <>
            <details><summary className="btn btn-sm">Changer la phrase secrète</summary>
              <form action={reglerChiffrement} className="sv-ligne">
                <input type="hidden" name="quoi" value="changer" />
                <input type="password" name="ancienne" placeholder="Phrase actuelle" aria-label="Phrase secrète actuelle" required autoComplete="off" />
                <input type="password" name="phrase1" placeholder="Nouvelle phrase (12 caractères mini)" aria-label="Nouvelle phrase secrète" minLength={12} required autoComplete="new-password" />
                <input type="password" name="phrase2" placeholder="Retape-la" aria-label="Confirmer la nouvelle phrase" minLength={12} required autoComplete="new-password" />
                <label className="chk"><input type="checkbox" name="note" required /><span>Je l&apos;ai notée en lieu sûr</span></label>
                <Mdp /><button className="btn btn-sm btn-primary">Changer</button>
              </form>
              <small className="muted">Les sauvegardes déjà faites gardent l&apos;ancienne phrase.</small>
            </details>
            <details><summary className="btn btn-sm">Désactiver</summary>
              <form action={reglerChiffrement} className="sv-ligne"><input type="hidden" name="quoi" value="desactiver" /><Mdp /><button className="btn btn-sm btn-danger">Désactiver le chiffrement</button></form>
            </details>
          </>
        ) : (
          <form action={reglerChiffrement} className="sv-ligne" id="sv-activer-chiffrement">
            <input type="hidden" name="quoi" value="activer" />
            <input type="password" name="phrase1" placeholder="Phrase secrète (12 caractères mini)" aria-label="Phrase secrète" minLength={12} required autoComplete="new-password" />
            <input type="password" name="phrase2" placeholder="Retape-la" aria-label="Confirmer la phrase secrète" minLength={12} required autoComplete="new-password" />
            <label className="chk"><input type="checkbox" name="note" required /><span>Je l&apos;ai notée en lieu sûr : sans elle, mes sauvegardes chiffrées sont perdues</span></label>
            <Mdp /><button className="btn btn-sm btn-primary">Activer le chiffrement</button>
          </form>
        )}
      </fieldset>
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
                  <td className="muted rt-fic">{r.fichier}</td>
                  <td className="r">{taille(r.taille)}{r.chiffree && <span title="Chiffrée (AES-256-GCM)"> 🔒</span>}</td>
                  <td>{r.destinations.length ? r.destinations.map((d, i) => <span key={i} className={`sv-dest ${d.ok ? (d.supprimee ? "sup" : "ok") : "ko"}`} title={d.message ?? (d.supprimee ? "Supprimée (copies conservées dépassées)" : "")}>{NOMS_DEST[d.dest as keyof typeof NOMS_DEST] ?? d.dest}{d.ok ? (d.supprimee ? " (effacée)" : " ✓") : " ✗"}</span>) : <span className="muted">Aucune destination</span>}</td>
                  <td>{r.user_name ?? "Automatique"}</td>
                  <td className="sv-actions">
                    {dispo && (
                      <details className="sv-resto"><summary className="btn btn-sm">Télécharger</summary>
                        <form method="post" action="/app/sauvegardes/fichier" className="sv-confirme"><input type="hidden" name="id" value={r.id} /><Mdp /><button className="btn btn-sm">OK</button></form>
                      </details>
                    )}
                    {dispo && <Link className="btn btn-sm" href={`/app/parametres/restauration?id=${r.id}`}>Restaurer</Link>}
                  </td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={7} className="muted">Aucune sauvegarde pour l&apos;instant.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
