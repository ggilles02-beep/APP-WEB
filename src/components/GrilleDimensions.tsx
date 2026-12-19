"use client";

import { useMemo, useState } from "react";

export type EnfantGrille = { id: string; dimVals: Record<number, string>; stock: number | null; pa: string };

/**
 * Grille de saisie d'un article générique (GYL 12 déc.) : une case de quantité par article dimensionné,
 * dimension 1 en lignes, dimension 2 en colonnes (les autres dimensions s'ajoutent à la ligne).
 * Valider insère une ligne par case remplie.
 */
export function GrilleDimensions({ titre, enfants, noms, ordre, onValider, onFermer }: {
  titre: string; enfants: EnfantGrille[]; noms: string[]; ordre: Record<number, string[]>;
  onValider: (qtys: Record<string, string>) => void; onFermer: () => void;
}) {
  const dims = useMemo(() => [...new Set(enfants.flatMap((e) => Object.keys(e.dimVals).map(Number)))].sort((a, b) => a - b), [enfants]);
  const rangs = (d: number) => (v: string) => { const i = (ordre[d] ?? []).indexOf(v); return i < 0 ? 999 : i; };
  const dc = dims.length > 1 ? dims[1] : null; // dimension en colonnes
  const dl = dims.filter((d) => d !== dc); // dimensions en lignes
  const cols = dc ? [...new Set(enfants.map((e) => e.dimVals[dc] ?? ""))].sort((a, b) => rangs(dc)(a) - rangs(dc)(b)) : [""];
  const cleLigne = (e: EnfantGrille) => dl.map((d) => e.dimVals[d] ?? "").join(" / ");
  const lignes = [...new Map(enfants.map((e) => [cleLigne(e), e])).entries()].sort((a, b) => {
    for (const d of dl) { const r = rangs(d)(a[1].dimVals[d] ?? "") - rangs(d)(b[1].dimVals[d] ?? ""); if (r) return r; }
    return 0;
  }).map(([k]) => k);
  const [q, setQ] = useState<Record<string, string>>({});
  const trouve = (l: string, c: string) => enfants.find((e) => cleLigne(e) === l && (dc ? (e.dimVals[dc] ?? "") === c : true));
  const total = Object.values(q).reduce((s, v) => s + (Number(v.replace(",", ".")) || 0), 0);
  return (
    <div className="grille-dim-fond" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="grille-dim card" role="dialog" aria-label={`Grille ${titre}`} onKeyDown={(e) => { if (e.key === "Escape") onFermer(); }}>
        <div className="row"><b>{titre}</b><span className="spacer" /><span className="muted">{dl.map((d) => noms[d - 1]).join(" / ")}{dc ? ` × ${noms[dc - 1]}` : ""}</span></div>
        <div className="grille-dim-zone">
          <table className="list">
            <thead><tr><th>{dl.map((d) => noms[d - 1]).join(" / ")}</th>{cols.map((c) => <th key={c} className="num">{c || "Quantité"}</th>)}</tr></thead>
            <tbody>
              {lignes.map((l) => (
                <tr key={l}>
                  <td><b>{l}</b></td>
                  {cols.map((c) => {
                    const e = trouve(l, c);
                    return (
                      <td key={c} className="num">
                        {e ? <input inputMode="decimal" className="qty-in" value={q[e.id] ?? ""} aria-label={`${l} ${c}`} title={`Stock ${e.stock ?? 0}${e.pa ? ` · PA ${e.pa}` : ""}`}
                          onChange={(ev) => setQ((x) => ({ ...x, [e.id]: ev.target.value }))} onKeyDown={(ev) => { if (ev.key === "Enter") { ev.preventDefault(); onValider(q); } }} /> : <span className="muted">—</span>}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="row">
          <span className="muted">Total : <b>{total.toLocaleString("fr-FR")}</b></span><span className="spacer" />
          <button type="button" className="btn" onClick={onFermer}>Annuler</button>
          <button type="button" className="btn btn-primary" onClick={() => onValider(q)} disabled={!total}>Insérer les lignes</button>
        </div>
      </div>
    </div>
  );
}
