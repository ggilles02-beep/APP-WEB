"use client";
import { useState } from "react";

/** Établissement puis dépôts à inventorier (GYL 12 déc.) : un, plusieurs ou tous les dépôts de l'établissement choisi. */
export function ChoixDepotInventaire({ etabs, depots, etab, choisis }: { etabs: { code: string; name: string }[]; depots: { code: string; name: string; etablissement: string }[]; etab: string; choisis: string[] }) {
  const [e, setE] = useState(etab);
  const siens = depots.filter((d) => d.etablissement === e);
  const [sel, setSel] = useState<string[]>(choisis);
  const actifs = sel.filter((c) => siens.some((d) => d.code === c));
  const coches = actifs.length ? actifs : siens.slice(0, 1).map((d) => d.code);
  const tous = coches.length === siens.length;
  return (
    <>
      <div className="field"><label htmlFor="inv-etab">Établissement</label>
        <select id="inv-etab" name="etab" value={e} onChange={(x) => { setE(x.target.value); setSel([]); }}>
          {etabs.map((x) => <option key={x.code} value={x.code}>{x.code} · {x.name}</option>)}
        </select>
      </div>
      <div className="field" style={{ gridColumn: "span 2" }}><label>Dépôts à inventorier</label>
        <div className="row" style={{ gap: ".3rem .9rem", minHeight: "2.1rem", alignItems: "center" }}>
          <label className="chk" style={{ margin: 0 }}><input type="checkbox" checked={tous} onChange={(x) => setSel(x.target.checked ? siens.map((d) => d.code) : siens.slice(0, 1).map((d) => d.code))} /><span><b>Tous</b></span></label>
          {siens.map((d) => (
            <label key={d.code} className="chk" style={{ margin: 0 }}>
              <input type="checkbox" name="depot" value={d.code} checked={coches.includes(d.code)} onChange={(x) => setSel(x.target.checked ? [...coches, d.code] : coches.filter((c) => c !== d.code))} /><span>{d.code} · {d.name}</span>
            </label>
          ))}
        </div>
      </div>
    </>
  );
}
