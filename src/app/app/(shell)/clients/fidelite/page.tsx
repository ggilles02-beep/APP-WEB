import { requireManager } from "@/lib/auth";
import { DEFAULT_LOYALTY } from "@/lib/metiers";
import { saveLoyalty } from "../actions";

export default async function Fidelite({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const { tenant } = await requireManager();
  const { ok } = await searchParams;
  const l = { ...DEFAULT_LOYALTY, ...tenant.settings.loyalty };
  return (
    <>
      <h1>Programme de fidélité</h1>
      {ok && <p className="ok">✅ Programme enregistré</p>}
      <form action={saveLoyalty} className="card" style={{ maxWidth: 640 }}>
        <label className="row" style={{ fontWeight: 400 }}>
          <input type="checkbox" name="enabled" defaultChecked={l.enabled} /> <b>Activer la carte de fidélité</b>
        </label>
        <p className="muted">Les clients gagnent des points à chaque achat quand ils sont choisis à la caisse. Une annulation retire les points.</p>
        <div className="grid2">
          <div className="field"><label>Points gagnés par euro dépensé</label><input name="pointsPerEuro" defaultValue={String(l.pointsPerEuro).replace(".", ",")} inputMode="decimal" /></div>
          <div className="field"><label>Points nécessaires pour une récompense</label><input name="threshold" defaultValue={l.threshold} inputMode="numeric" /></div>
          <div className="field"><label>Valeur de la récompense (€)</label><input name="reward" defaultValue={(l.rewardCents / 100).toFixed(2).replace(".", ",")} inputMode="decimal" /></div>
        </div>
        <p className="muted">
          Exemple : avec {l.pointsPerEuro} point(s) par euro et une récompense à {l.threshold} points, le client obtient{" "}
          {(l.rewardCents / 100).toFixed(2).replace(".", ",")} € tous les {Math.round(l.threshold / (l.pointsPerEuro || 1))} € d&apos;achats.
        </p>
        <button className="btn btn-primary">Enregistrer</button>
      </form>
    </>
  );
}
