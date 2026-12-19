/** Barre « Depuis une pièce » + « Reprendre les lignes » des saisies d'achat (GYL 11 déc. : comme l'annonce de livraison). */
export function RepriseSource({ label, nom, valeur, groupes, caches = {} }: {
  label: string;
  nom: string;
  valeur?: string;
  groupes: { titre: string; options: { value: string; label: string }[] }[];
  caches?: Record<string, string>;
}) {
  const utiles = groupes.filter((g) => g.options.length);
  return (
    <form className="row reprise-source" style={{ gap: ".5rem", marginBottom: ".8rem" }}>
      {Object.entries(caches).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <label htmlFor={`rs-${nom}`}>{label}</label>
      <select id={`rs-${nom}`} name={nom} defaultValue={valeur ?? ""}>
        <option value="">— Aucune —</option>
        {utiles.length === 1
          ? utiles[0].options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)
          : utiles.map((g) => <optgroup key={g.titre} label={g.titre}>{g.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</optgroup>)}
      </select>
      <button className="btn">Reprendre les lignes</button>
    </form>
  );
}
