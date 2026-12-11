import type { DimCrit, DimOpts } from "@/lib/dimcrit";

/**
 * Sélecteurs « masque + valeur de chaque dimension ». Sans onChange : champs de formulaire (pages serveur, GET).
 * Avec onChange : contrôlés (composants client). Les dimensions proposées suivent le masque choisi.
 */
export function DimSelects({ opts, values, onChange, idPrefix = "df" }: { opts: DimOpts; values: DimCrit; onChange?: (k: string, v: string) => void; idPrefix?: string }) {
  if (!opts.actif) return null;
  const m = opts.masques.find((x) => x.code === values.masque);
  const dims = (m ? m.dims : Array.from({ length: opts.nb }, (_, i) => i + 1)).filter((d) => opts.vals[d]?.length);
  const ctl = (k: string) => (onChange ? { value: values[k] ?? "", onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onChange(k, e.target.value) } : { name: k, defaultValue: values[k] ?? "" });
  return (
    <>
      {opts.masques.length > 0 && (
        <div className="field">
          <label htmlFor={`${idPrefix}-masque`}>Masque</label>
          <select id={`${idPrefix}-masque`} {...ctl("masque")}>
            <option value="">{"<< Tous >>"}</option>
            {opts.masques.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
          </select>
        </div>
      )}
      {dims.map((d) => (
        <div key={d} className="field">
          <label htmlFor={`${idPrefix}-dim${d}`}>{opts.noms[d - 1]}</label>
          <select id={`${idPrefix}-dim${d}`} {...ctl(`dim${d}`)}>
            <option value="">{"<< Toutes >>"}</option>
            {opts.vals[d].map((v) => <option key={v} value={v}>{v}</option>)}
          </select>
        </div>
      ))}
    </>
  );
}
