import type { CaissePrefs } from "@/lib/metiers";

/** Préférences de caisse : modes de paiement autorisés, rendu de monnaie, écart de change, retour de tickets, liaison des règlements. */
export function PrefsPaiement({ p, modes, actifs }: { p: CaissePrefs["paiement"]; modes: { code: string; label: string }[]; actifs: string[] }) {
  return (
    <section className="pf-bloc">
      <h3 className="se-sub">Modes de paiement</h3>
      <input type="hidden" name="pai_present" value="1" />
      <div className="pf-modes" role="group" aria-label="Modes de paiement autorisés">
        {modes.map((m) => (
          <label key={m.code} className="chk"><input type="checkbox" name="paiements" value={m.code} defaultChecked={!actifs.length || actifs.includes(m.code)} /><span>{m.label}</span></label>
        ))}
      </div>
      <div className="field pf-ligne">
        <label htmlFor="pai_rendu">Rendu monnaie</label>
        <select id="pai_rendu" name="pai_rendu" defaultValue={p.rendu}>{modes.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select>
      </div>
      <div className="field pf-ligne">
        <label htmlFor="pai_ecart">Écart de change</label>
        <select id="pai_ecart" name="pai_ecart" defaultValue={p.ecartChange}><option value="">Aucun</option>{modes.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</select>
      </div>
      <div className="field pf-ligne">
        <label htmlFor="pai_retour">Retour de tickets</label>
        <select id="pai_retour" name="pai_retour" defaultValue={p.retour}><option value="avoir">Avoir émis</option></select>
      </div>
      <label className="chk"><input type="checkbox" name="pai_liaison" defaultChecked={p.liaison} /><span>Liaison des règlements</span></label>
    </section>
  );
}
