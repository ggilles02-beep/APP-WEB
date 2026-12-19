"use client";

import { useMemo, useState } from "react";
import type { DimInfo, DimOpts } from "@/lib/dimcrit";

type A = { id: string; name: string; sku: string | null; ean?: string | null; codes?: string[]; stock?: number | null; gen?: { id: string; sku: string; name: string }; cl?: { f?: string | null }; four?: Record<string, unknown>; dim?: DimInfo };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/**
 * Fichier des articles en fenêtre (double-clic sur « Code article », GYL 12 déc.) : recherche qui filtre à chaque caractère
 * (débuts d'abord), choix d'un ou plusieurs articles. Un article générique ouvre la grille de ses dimensions.
 */
export function FichierArticles({ products, dimOpts, onValider, onFermer }: { products: A[]; dimOpts?: DimOpts; onValider: (ids: string[], gen?: { id: string; sku: string; name: string }) => void; onFermer: () => void }) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  // Filtres : classement (famille), fournisseur et dimensions.
  const [famille, setFamille] = useState("");
  const [fourn, setFourn] = useState("");
  const [dimsF, setDimsF] = useState<Record<number, string>>({});
  const familles = useMemo(() => [...new Set(products.map((p) => p.cl?.f).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "fr")), [products]);
  const fournisseurs = useMemo(() => [...new Set(products.flatMap((p) => Object.keys(p.four ?? {})))].sort((a, b) => a.localeCompare(b, "fr")), [products]);
  const dimsActives = dimOpts?.actif ? Array.from({ length: dimOpts.nb }, (_, i) => i + 1).filter((d) => (dimOpts.vals[d] ?? []).length) : [];
  const retenus = useMemo(() => products.filter((p) => (!famille || p.cl?.f === famille) && (!fourn || (p.four && fourn in p.four)) && Object.entries(dimsF).every(([d, v]) => !v || p.dim?.dimVals[Number(d)] === v)), [products, famille, fourn, dimsF]);
  // Un générique = une ligne (ses articles dimensionnés sont regroupés).
  const lignes = useMemo(() => {
    const gens = new Map<string, { id: string; sku: string; name: string; n: number }>();
    const simples: A[] = [];
    for (const p of retenus) { if (p.gen) { const g = gens.get(p.gen.id) ?? { ...p.gen, n: 0 }; g.n++; gens.set(p.gen.id, g); } else simples.push(p); }
    return [
      ...[...gens.values()].map((g) => ({ key: `g${g.id}`, code: g.sku, name: g.name, detail: `${g.n} articles dimensionnés`, gen: { id: g.id, sku: g.sku, name: g.name } as A["gen"], id: "" })),
      ...simples.map((p) => ({ key: p.id, code: p.sku ?? p.ean ?? "", name: p.name, detail: p.stock != null ? `stock ${p.stock}` : "", gen: undefined as A["gen"], id: p.id })),
    ];
  }, [retenus]);
  const nq = norm(q);
  const vues = useMemo(() => {
    if (!nq) return lignes.slice(0, 300);
    const r = (l: (typeof lignes)[number]) => (norm(l.code).startsWith(nq) || norm(l.name).startsWith(nq) ? 0 : norm(l.name).split(/\s+/).some((m) => m.startsWith(nq)) ? 1 : norm(`${l.code} ${l.name}`).includes(nq) ? 2 : -1);
    return lignes.map((l) => ({ l, r: r(l) })).filter((x) => x.r >= 0).sort((a, b) => a.r - b.r || a.l.name.localeCompare(b.l.name, "fr")).map((x) => x.l).slice(0, 300);
  }, [lignes, nq]);
  const choisir = (l: (typeof lignes)[number]) => { if (l.gen) onValider([], l.gen); else onValider([l.id]); };
  return (
    <div className="grille-dim-fond" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="grille-dim card" role="dialog" aria-label="Fichier des articles" onKeyDown={(e) => { if (e.key === "Escape") onFermer(); }}>
        <div className="row"><b>Fichier des articles</b><span className="spacer" /><span className="muted">{vues.length} article(s)</span></div>
        <div className="row" style={{ alignItems: "flex-end", gap: ".5rem" }}>
          {familles.length > 0 && <div className="field" style={{ margin: 0 }}><label>Famille</label><select value={famille} onChange={(e) => setFamille(e.target.value)}><option value="">Toutes</option>{familles.map((f) => <option key={f}>{f}</option>)}</select></div>}
          {fournisseurs.length > 0 && <div className="field" style={{ margin: 0 }}><label>Fournisseur</label><select value={fourn} onChange={(e) => setFourn(e.target.value)}><option value="">Tous</option>{fournisseurs.map((f) => <option key={f}>{f}</option>)}</select></div>}
          {dimsActives.map((d) => <div key={d} className="field" style={{ margin: 0 }}><label>{dimOpts!.noms[d - 1]}</label><select value={dimsF[d] ?? ""} onChange={(e) => setDimsF((x) => ({ ...x, [d]: e.target.value }))}><option value="">Toutes</option>{(dimOpts!.vals[d] ?? []).map((v) => <option key={v}>{v}</option>)}</select></div>)}
        </div>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, code-barres ou désignation" aria-label="Recherche d'article"
          onKeyDown={(e) => { if (e.key === "Enter" && vues.length === 1) choisir(vues[0]); }} />
        <div className="grille-dim-zone">
          <table className="list">
            <thead><tr><th style={{ width: 28 }} /><th>Code</th><th>Désignation</th><th>Détail</th></tr></thead>
            <tbody>
              {vues.map((l) => (
                <tr key={l.key} className="ligne-clic" onDoubleClick={() => choisir(l)}>
                  <td>{!l.gen && <input type="checkbox" checked={sel.has(l.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })} />}</td>
                  <td><b>{l.code}</b></td><td>{l.name}</td>
                  <td className="muted">{l.gen ? <button type="button" className="btn btn-sm" onClick={() => choisir(l)}>Grille · {l.detail}</button> : l.detail}</td>
                </tr>
              ))}
              {!vues.length && <tr><td colSpan={4} className="muted">Aucun article.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="row"><span className="spacer" />
          <button type="button" className="btn" onClick={onFermer}>Annuler</button>
          <button type="button" className="btn btn-primary" disabled={!sel.size} onClick={() => onValider([...sel])}>Insérer {sel.size || ""} sélectionné(s)</button>
        </div>
      </div>
    </div>
  );
}
