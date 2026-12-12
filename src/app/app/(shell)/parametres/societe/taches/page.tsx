import { and, asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireManager } from "@/lib/auth";
import { JEUX } from "@/lib/echanges-serveur";
import { FREQUENCES, JOURS_SEMAINE, TYPES_TACHE, libelleFrequence } from "@/lib/taches";
import { ajouterTache, basculerTache, executerMaintenant, supprimerTache } from "./actions";

const fr = (d?: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}` : "—");
const ERR: Record<string, string> = { champs: "Choisis un type et une fréquence.", titre: "Donne un titre au rappel.", jeu: "Choisis le jeu de données à exporter." };

/** Tâches planifiées : traitements automatiques et rappels personnalisés, avec leur journal. */
export default async function TachesPlanifiees({ searchParams }: { searchParams: Promise<{ ok?: string; err?: string; lance?: string }> }) {
  const { tenant } = await requireManager();
  const sp = await searchParams;
  const [taches, journal, users] = await Promise.all([
    db.query.tachesPlanifiees.findMany({ where: eq(schema.tachesPlanifiees.tenantId, tenant.id), orderBy: asc(schema.tachesPlanifiees.nom) }),
    db.query.tachesPlanifieesJournal.findMany({ where: eq(schema.tachesPlanifieesJournal.tenantId, tenant.id), orderBy: desc(schema.tachesPlanifieesJournal.createdAt), limit: 25 }),
    db.query.users.findMany({ where: and(eq(schema.users.tenantId, tenant.id), eq(schema.users.active, true)), columns: { name: true }, orderBy: asc(schema.users.name) }),
  ]);
  return (
    <>
      <p className="muted soc-path">Administration › Gestion commerciale</p>
      <h1>Tâches planifiées</h1>
      {sp.ok && <p className="ok">Enregistré.</p>}
      {sp.lance && <p className="ok">Tâche exécutée (voir le journal).</p>}
      {sp.err && ERR[sp.err] && <p className="error">{ERR[sp.err]}</p>}
      <form action={ajouterTache} className="card row filtres-1l" style={{ alignItems: "flex-end", flexWrap: "wrap", marginBottom: ".4rem" }}>
        <div className="field"><label htmlFor="t-n">Nom</label><input id="t-n" name="nom" maxLength={120} /></div>
        <div className="field"><label htmlFor="t-t">Tâche</label><select id="t-t" name="type" defaultValue="abonnements">{Object.entries(TYPES_TACHE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></div>
        <div className="field"><label htmlFor="t-ti">Titre du rappel</label><input id="t-ti" name="titre" maxLength={160} /></div>
        <div className="field"><label htmlFor="t-je">Jeu de données</label><select id="t-je" name="jeu"><option value="">—</option>{JEUX.map((j) => <option key={j.nom} value={j.nom}>{j.label}</option>)}</select></div>
        <div className="field"><label htmlFor="t-as">Pour</label><select id="t-as" name="assigne"><option value="">—</option>{users.map((u) => <option key={u.name}>{u.name}</option>)}</select></div>
        <div className="field"><label htmlFor="t-f">Fréquence</label><select id="t-f" name="frequence" defaultValue="quotidienne">{Object.entries(FREQUENCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="field"><label htmlFor="t-h">Heure</label><input id="t-h" name="heure" type="time" defaultValue="07:00" /></div>
        <div className="field"><label htmlFor="t-js">Jour de la semaine</label><select id="t-js" name="jourSem" defaultValue="1">{JOURS_SEMAINE.slice(1).map((j, i) => <option key={j} value={i + 1}>{j}</option>)}</select></div>
        <div className="field"><label htmlFor="t-j">Jour du mois</label><select id="t-j" name="jour" defaultValue="1">{Array.from({ length: 28 }, (_, i) => <option key={i + 1} value={i + 1}>{i + 1}</option>)}</select></div>
        <div className="field"><label htmlFor="t-p">Toutes les (h)</label><input id="t-p" name="pas" type="number" min={1} max={168} defaultValue={1} style={{ width: "4.5rem" }} /></div>
        <button className="btn btn-primary">Ajouter</button>
      </form>
      <table className="list an-liste">
        <thead><tr><th>Nom</th><th>Tâche</th><th>Fréquence</th><th>Prochaine</th><th>Dernière exécution</th><th /></tr></thead>
        <tbody>
          {taches.map((t) => (
            <tr key={t.id} style={t.actif ? undefined : { opacity: .55 }}>
              <td><b>{t.nom}</b>{t.type === "rappel" && t.params.titre ? <span className="muted"> · {t.params.titre}</span> : null}</td>
              <td>{TYPES_TACHE[t.type as keyof typeof TYPES_TACHE]?.label ?? t.type}</td><td>{libelleFrequence(t)}</td>
              <td>{t.actif ? fr(t.prochaine) : "Suspendue"}</td>
              <td>{t.derniere ? <>{fr(t.derniere)} <span style={{ color: t.dernierStatut === "ok" ? "#047857" : "#dc2626" }}>{t.dernierMessage}</span></> : "—"}</td>
              <td>
                <div className="row" style={{ gap: ".25rem" }}>
                  <form action={executerMaintenant}><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm">Exécuter</button></form>
                  <form action={basculerTache}><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm">{t.actif ? "Suspendre" : "Activer"}</button></form>
                  <form action={supprimerTache}><input type="hidden" name="id" value={t.id} /><button className="btn btn-sm btn-danger">Supprimer</button></form>
                </div>
              </td>
            </tr>
          ))}
          {!taches.length && <tr><td colSpan={6} className="muted">Aucune tâche planifiée.</td></tr>}
        </tbody>
      </table>
      <h2>Journal</h2>
      <table className="list an-liste">
        <thead><tr><th>Début</th><th>Tâche</th><th>Lancement</th><th>Résultat</th></tr></thead>
        <tbody>
          {journal.map((j) => (
            <tr key={j.id}><td>{fr(j.debut)}</td><td>{j.nom}</td><td>{j.declencheur === "manuel" ? "Manuel" : "Automatique"}</td><td style={{ color: j.statut === "ok" ? undefined : "#dc2626" }}>{j.message}</td></tr>
          ))}
          {!journal.length && <tr><td colSpan={4} className="muted">Rien pour l&apos;instant.</td></tr>}
        </tbody>
      </table>
    </>
  );
}
