import { CASES_AFF, type SelAff } from "@/lib/stock-generiques";

/** Cases à cocher « Articles simples / génériques / dimensionnés » à placer dans un formulaire de filtres (se soumet comme les autres filtres). */
export function ChoixAffichage({ sel }: { sel: SelAff }) {
  return (
    <div className="field" style={{ margin: 0 }}>
      <label>Affichage</label>
      <div className="row" style={{ gap: ".7rem", height: "2.1rem", alignItems: "center" }}>
        <input type="hidden" name="affm" value="1" />
        {CASES_AFF.map((c) => (
          <label key={c.k} className="chk" style={{ margin: 0 }}><input type="checkbox" name="af" value={c.k} defaultChecked={sel[c.k]} /><span>{c.label}</span></label>
        ))}
      </div>
    </div>
  );
}
