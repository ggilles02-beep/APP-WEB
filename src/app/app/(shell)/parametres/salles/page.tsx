import { requireManager } from "@/lib/auth";
import { planningFor, sallesFor } from "@/lib/salle";
import { savePlanningConf, saveSalles } from "@/app/app/caisse/salle-actions";
import { SallesEditor } from "./SallesEditor";

/** Paramètres > Caisses > Tables et planning : plan de salle (restauration) et horaires du planning (services). */
export default async function Salles({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const m = tenant.settings.modules;
  const pl = planningFor(tenant.settings);
  return (
    <>
      <h1>Tables et planning</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      {!m.salle && !m.planning && <p className="muted">Active « Gestion des tables » ou « Planning » dans <a href="/app/parametres">Paramètres &gt; Activité et modules</a>.</p>}
      {m.salle && (
        <form action={saveSalles} className="card soc-card">
          <h2 style={{ marginTop: 0 }}>Plan de salle</h2>
          <p className="muted">Les salles apparaissent en onglets sur le plan de salle de l&apos;écran de caisse. Une table occupée garde son ticket jusqu&apos;à l&apos;encaissement, même si on change de caisse.</p>
          <SallesEditor initial={sallesFor(tenant.settings)} />
          <button className="btn btn-primary" style={{ marginTop: "1rem" }}>Enregistrer le plan de salle</button>
        </form>
      )}
      {m.planning && (
        <form action={savePlanningConf} className="card soc-card" id="planning" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>Planning</h2>
          <div className="grid3">
            <div className="field"><label htmlFor="debut">Ouverture</label><input id="debut" name="debut" type="time" defaultValue={pl.debut} /></div>
            <div className="field"><label htmlFor="fin">Fermeture</label><input id="fin" name="fin" type="time" defaultValue={pl.fin} /></div>
            <div className="field"><label htmlFor="pas">Créneaux de</label><select id="pas" name="pas" defaultValue={pl.pas}>{[10, 15, 20, 30, 60].map((n) => <option key={n} value={n}>{n} minutes</option>)}</select></div>
          </div>
          <p className="muted">Les prestataires sont les vendeurs actifs (Collaborateurs). La durée d&apos;un rendez-vous vient de la fiche de la prestation (Durée en minutes).</p>
          <button className="btn btn-primary">Enregistrer</button>
        </form>
      )}
    </>
  );
}
