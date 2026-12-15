/** Critère « Caisse » (liste de choix, Toutes par défaut) : un magasin peut avoir plusieurs caisses. Rien à afficher avec une seule caisse. */
export function ChoixCaisse({ caisses, value, name = "caisse" }: { caisses: { code: string; label: string }[]; value: string; name?: string }) {
  if (caisses.length < 2) return null;
  return (
    <div className="field">
      <select id={`f-${name}`} name={name} aria-label="Caisse" defaultValue={value}>
        <option value="">Toutes les caisses</option>
        {caisses.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
      </select>
    </div>
  );
}
