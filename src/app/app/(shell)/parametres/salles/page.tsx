import { requireManager } from "@/lib/auth";
import { dureeReservation, planningFor, sallesFor } from "@/lib/salle";
import { savePlanningConf, saveSalles } from "@/app/app/caisse/salle-actions";
import { SallesEditor } from "./SallesEditor";

/** Paramètres > Caisses > Plan de salle / Planning (titre selon les modules actifs) : plan de salle (restauration) et horaires du planning (services). */
export default async function Salles({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const m = tenant.settings.modules;
  const pl = planningFor(tenant.settings);
  return (
    <>
      <h1>{m.salle && m.planning ? "Tables et planning" : m.salle ? "Plan de salle" : m.planning ? "Planning" : "Tables et planning"}</h1>
      {ok && <p className="ok">✅ Enregistré</p>}
      {!m.salle && !m.planning && <p className="muted">Active « Gestion des tables » ou « Planning » dans <a href="/app/parametres">Paramètres &gt; Activité et modules</a>.</p>}
      {m.salle && (
        <form action={saveSalles} className="card soc-card">
          <h2 style={{ marginTop: 0 }}>Plan de salle</h2>
          <div className="field" style={{ maxWidth: 260 }}><label htmlFor="duree">Durée d&apos;une réservation (minutes)</label><input id="duree" name="duree" type="number" min={30} max={360} step={15} defaultValue={dureeReservation(tenant.settings)} /></div>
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
