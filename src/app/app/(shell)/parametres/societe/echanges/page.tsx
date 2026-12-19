import { FUSEAU } from "@/lib/fuseau";
import Link from "next/link";
import { eq, and } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { JEUX, echangesDisponibles, listerEchanges } from "@/lib/echanges-serveur";
import { libelleFrequence } from "@/lib/taches";
import { exporterMaintenant, programmerExport, supprimerFichier } from "./actions";

const fr = (d: Date) => d.toLocaleString("fr-FR", { timeZone: FUSEAU, dateStyle: "short", timeStyle: "short" });

/** Échanges de données : exports de fichiers (à la demande ou programmés) déposés dans le dossier d'échange du serveur. */
export default async function Echanges({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const [fichiers, taches] = await Promise.all([
    listerEchanges(tenant.id),
    db.query.tachesPlanifiees.findMany({ where: and(eq(schema.tachesPlanifiees.tenantId, tenant.id), eq(schema.tachesPlanifiees.type, "export")) }),
  ]);
  return (
    <>
      <p className="muted soc-path">Administration › Gestion commerciale</p>
      <h1>Échanges de données</h1>
      {sp.ok && <p className="ok">Enregistré.</p>}
      {sp.err && <p className="error">{sp.err === "jeu" ? "Choisis un jeu de données." : sp.err}</p>}
      {!echangesDisponibles() && <p className="error">Le dossier d&apos;échange n&apos;existe pas sur cet hébergement.</p>}
      <div className="row" style={{ gap: ".6rem", alignItems: "stretch", flexWrap: "wrap" }}>
        <form action={exporterMaintenant} className="card row filtres-1l" style={{ alignItems: "flex-end" }}>
          <div className="field"><label htmlFor="e-j">Exporter maintenant</label><select id="e-j" name="jeu">{JEUX.map((j) => <option key={j.nom} value={j.nom}>{j.label}</option>)}</select></div>
          <button className="btn btn-primary">Exporter</button>
        </form>
        <form action={programmerExport} className="card row filtres-1l" style={{ alignItems: "flex-end" }}>
          <div className="field"><label htmlFor="p-j">Programmer l&apos;export de</label><select id="p-j" name="jeu">{JEUX.map((j) => <option key={j.nom} value={j.nom}>{j.label}</option>)}</select></div>
          <div className="field"><label htmlFor="p-f">Fréquence</label><select id="p-f" name="frequence" defaultValue="quotidienne"><option value="quotidienne">Chaque jour</option><option value="hebdomadaire">Chaque semaine (lundi)</option><option value="mensuelle">Chaque mois (le 1er)</option></select></div>
          <div className="field"><label htmlFor="p-h">Heure</label><input id="p-h" type="time" name="heure" defaultValue="06:00" /></div>
          <button className="btn">Programmer</button>
        </form>
      </div>
      {taches.length > 0 && (
        <p className="muted" style={{ margin: ".4rem 0" }}>Programmés : {taches.map((t) => `${t.nom} (${libelleFrequence(t)})`).join(" · ")} — <Link href="/app/parametres/societe/taches">Tâches planifiées</Link></p>
      )}
      <h2>Fichiers</h2>
      <table className="list an-liste">
        <thead><tr><th>Fichier</th><th>Date</th><th className="num">Taille</th><th /></tr></thead>
        <tbody>
          {fichiers.map((f) => (
            <tr key={f.nom}><td>{f.nom}</td><td>{fr(f.date)}</td><td className="num">{Math.max(1, Math.round(f.taille / 1024)).toLocaleString("fr-FR")} Ko</td>
              <td><div className="row" style={{ gap: ".25rem" }}>
                <a className="btn btn-sm" href={`/app/echanges-fichier?f=${encodeURIComponent(f.nom)}`}>Télécharger</a>
                <form action={supprimerFichier}><input type="hidden" name="nom" value={f.nom} /><button className="btn btn-sm btn-danger">Supprimer</button></form>
              </div></td></tr>
          ))}
          {!fichiers.length && <tr><td colSpan={4} className="muted">Aucun fichier.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
