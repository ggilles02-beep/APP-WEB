
/** Filtres communs des écrans Statistics › Prévisionnel. */
export function PrevFiltres({ annee, scenario, etab, etabs, extra, scenarios }: { annee: number; scenario: string; etab: string; etabs: { code: string; name: string }[]; extra?: React.ReactNode; scenarios: { key: string; label: string }[] }) {
  return (
    <form className="row card no-print" style={{ gap: ".8rem", alignItems: "flex-end", flexWrap: "wrap", marginBottom: ".8rem" }}>
      <div className="field" style={{ margin: 0 }}><label htmlFor="pf-annee">Année</label><select id="pf-annee" name="annee" defaultValue={annee}>{[annee - 2, annee - 1, annee, annee + 1].map((a) => <option key={a}>{a}</option>)}</select></div>
      <div className="field" style={{ margin: 0 }}><label htmlFor="pf-sc">Scénario</label><select id="pf-sc" name="scenario" defaultValue={scenario}>{scenarios.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select></div>
      <div className="field" style={{ margin: 0 }}><label htmlFor="pf-etab">Établissement</label><select id="pf-etab" name="etab" defaultValue={etab}><option value="">Consolidé (tous)</option>{etabs.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}</select></div>
      {extra}
      <button className="btn">Afficher</button>
    </form>
  );
}

/** Barres mensuelles objectif (contour) / réalisé (plein), en SVG. */
export function BarresPrev({ obj, reel, ecoules, titre }: { obj: number[]; reel: number[]; ecoules: number; titre: string }) {
  const W = 720, H = 200, pad = 28, max = Math.max(1, ...obj, ...reel);
  const bw = (W - pad) / 12;
  const y = (v: number) => H - 22 - (Math.max(0, v) / max) * (H - 40);
  const M = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];
  return (
    <figure className="card" style={{ margin: 0 }}>
      <figcaption style={{ fontWeight: 600, marginBottom: ".3rem" }}>{titre} <span className="muted" style={{ fontWeight: 400, fontSize: ".85rem" }}>▭ objectif · ▮ réalisé</span></figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={titre}>
        <line x1={pad} x2={W} y1={H - 22} y2={H - 22} stroke="#d0d5dd" />
        {M.map((m, i) => {
          const x = pad + i * bw;
          return (
            <g key={i}>
              <rect x={x + bw * 0.15} y={y(obj[i])} width={bw * 0.7} height={H - 22 - y(obj[i])} fill="none" stroke="#98a2b3" strokeDasharray="3 2" rx={3} />
              {i < ecoules && <rect x={x + bw * 0.27} y={y(reel[i])} width={bw * 0.46} height={H - 22 - y(reel[i])} fill={reel[i] >= obj[i] ? "#16a34a" : reel[i] >= obj[i] * 0.9 ? "#f59e0b" : "#dc2626"} rx={3}><title>{`Réalisé ${(reel[i] / 100).toLocaleString("fr-FR")} € / objectif ${(obj[i] / 100).toLocaleString("fr-FR")} €`}</title></rect>}
              <text x={x + bw / 2} y={H - 6} textAnchor="middle" fontSize="11" fill="#667085">{m}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}
