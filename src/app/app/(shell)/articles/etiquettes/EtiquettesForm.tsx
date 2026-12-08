"use client";

import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { useEffect, useMemo, useRef, useState } from "react";
import { euros } from "@/lib/money";
import { ean13Svg, ean13Valide } from "@/lib/barcode";

export type EtqRow = {
  id: string; sku: string; name: string; dims: string; code: string; priceCents: number; poids: boolean;
  stock: number | null; famille: string; fournisseur: string; marque: string; active: boolean;
};

type Format = { key: string; label: string; w: number; h: number; cols: number; rows: number; planche: boolean };
const FORMATS: Format[] = [
  { key: "a4-3x8", label: "Planche A4 : 3 × 8 (70 × 37 mm)", w: 70, h: 37, cols: 3, rows: 8, planche: true },
  { key: "a4-4x10", label: "Planche A4 : 4 × 10 (52,5 × 29,7 mm)", w: 52.5, h: 29.7, cols: 4, rows: 10, planche: true },
  { key: "a4-2x7", label: "Planche A4 : 2 × 7 (105 × 42,4 mm)", w: 105, h: 42.4, cols: 2, rows: 7, planche: true },
  { key: "rl-50x30", label: "Rouleau : 50 × 30 mm", w: 50, h: 30, cols: 1, rows: 1, planche: false },
  { key: "rl-40x25", label: "Rouleau : 40 × 25 mm", w: 40, h: 25, cols: 1, rows: 1, planche: false },
];
const CONTENUS = [
  { key: "commerce", label: "Nom du commerce" },
  { key: "libelle", label: "Libellé" },
  { key: "dims", label: "Dimensions (taille, couleur…)" },
  { key: "sku", label: "Code article" },
  { key: "marque", label: "Marque" },
  { key: "prix", label: "Prix" },
  { key: "barre", label: "Code-barres" },
];
type Modele = { format: string; contenu: Record<string, boolean>; debut: number };
const MODELE_DEF: Modele = { format: "a4-3x8", contenu: { commerce: false, libelle: true, dims: true, sku: true, marque: false, prix: true, barre: true }, debut: 1 };
const CLE = "etiquettes_modele";
const s = (n: number) => (n > 1 ? "s" : "");
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function EtiquettesForm({ rows, commerce }: { rows: EtqRow[]; commerce: string }) {
  // ---- 1. Choix des articles ----
  const [mode, setMode] = useState<"demande" | "famille" | "fournisseur">("demande");
  const [q, setQ] = useState("");
  const [famille, setFamille] = useState("");
  const [fourn, setFourn] = useState("");
  const [inactifs, setInactifs] = useState(false);
  const [liste, setListe] = useState<{ id: string; qte: number }[]>([]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const base = rows.filter((r) => inactifs || r.active);
  const familles = useMemo(() => [...new Set(rows.map((r) => r.famille).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const fournisseurs = useMemo(() => [...new Set(rows.map((r) => r.fournisseur).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const candidats =
    mode === "famille" ? (famille ? base.filter((r) => r.famille === famille) : [])
    : mode === "fournisseur" ? (fourn ? base.filter((r) => r.fournisseur === fourn) : [])
    : q.trim().length >= 1 ? base.filter((r) => `${r.sku} ${r.name} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50) : [];

  // ---- 2. Quantités ----
  const [qteDef, setQteDef] = useState("1");
  const [selonStock, setSelonStock] = useState(false);
  const qteDe = (r: EtqRow) => (selonStock ? Math.max(0, Math.round(r.stock ?? 0)) : Math.max(0, Math.round(Number(qteDef) || 0)));
  const ajouter = (rs: EtqRow[]) => {
    const deja = new Set(liste.map((x) => x.id));
    setListe([...liste, ...rs.filter((r) => !deja.has(r.id)).map((r) => ({ id: r.id, qte: qteDe(r) }))]);
  };
  const appliquerQte = () => setListe(liste.map((x) => ({ ...x, qte: qteDe(byId.get(x.id)!) })));
  const setQte = (id: string, v: string) => setListe(liste.map((x) => (x.id === id ? { ...x, qte: Math.max(0, Math.min(999, Math.round(Number(v) || 0))) } : x)));
  const retirer = (id: string) => setListe(liste.filter((x) => x.id !== id));

  // ---- 3. Modèle (gardé sur ce poste) ----
  const [modele, setModele] = useState<Modele>(MODELE_DEF);
  useEffect(() => {
    // Mise en page des étiquettes : en base, propre à l'utilisateur.
    const appliquer = (m: Partial<Modele> | null) => { if (m && typeof m === "object") setModele({ ...MODELE_DEF, ...m, contenu: { ...MODELE_DEF.contenu, ...(m.contenu ?? {}) } }); };
    lirePreference(CLE).then((v) => {
      if (v) appliquer(v as Partial<Modele>);
      else { try { const old = JSON.parse(localStorage.getItem(CLE) ?? "null"); if (old) { appliquer(old); ecrirePreference(CLE, old); } } catch {} }
      try { localStorage.removeItem(CLE); } catch {}
    }).catch(() => {});
  }, []);
  const majModele = (m: Modele) => { setModele(m); ecrirePreference(CLE, m).catch(() => {}); };
  const fmt = FORMATS.find((f) => f.key === modele.format) ?? FORMATS[0];
  const c = modele.contenu;

  // ---- 4. Aperçu ----
  const etiquettes = liste.flatMap((x) => Array.from({ length: x.qte }, () => byId.get(x.id)!)).filter(Boolean);
  const vides = fmt.planche ? Math.max(0, Math.min(fmt.cols * fmt.rows - 1, (modele.debut || 1) - 1)) : 0;
  const total = etiquettes.length;
  const sansCode = liste.filter((x) => { const r = byId.get(x.id)!; return c.barre && !ean13Valide(r.code); }).length;

  const htmlEtiquette = (r: EtqRow) => {
    const prix = `${euros(r.priceCents)}${r.poids ? " /kg" : ""}`;
    return `<div class="etq">${c.commerce ? `<div class="e-com">${esc(commerce)}</div>` : ""}${c.libelle ? `<div class="e-lib">${esc(r.name.replace(r.dims, "").trim() || r.name)}</div>` : ""}${c.dims && r.dims ? `<div class="e-dim">${esc(r.dims)}</div>` : ""}${c.sku || c.marque ? `<div class="e-ref">${c.sku ? esc(r.sku) : ""}${c.sku && c.marque && r.marque ? " · " : ""}${c.marque ? esc(r.marque) : ""}</div>` : ""}${c.prix ? `<div class="e-prix">${esc(prix)}</div>` : ""}${c.barre ? (ean13Valide(r.code) ? `<div class="e-barre">${ean13Svg(r.code)}</div>` : r.code ? `<div class="e-code">${esc(r.code)}</div>` : "") : ""}</div>`;
  };
  const cssEtq = (f: Format) => `
    .planche { display: grid; grid-template-columns: repeat(${f.cols}, ${f.w}mm); grid-auto-rows: ${f.h}mm; ${f.planche ? `width: ${f.w * f.cols}mm; margin: 0 auto;` : ""} }
    .etq { box-sizing: border-box; width: ${f.w}mm; height: ${f.h}mm; padding: 1.5mm 2mm; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; font-family: Arial, sans-serif; color: #000; gap: .3mm; }
    .etq.vide { visibility: hidden; }
    .e-com { font-size: ${f.h < 28 ? 5.5 : 6.5}pt; text-transform: uppercase; letter-spacing: .3pt; }
    .e-lib { font-size: ${f.h < 28 ? 7 : 8.5}pt; font-weight: 700; line-height: 1.1; max-height: 2.2em; overflow: hidden; }
    .e-dim, .e-ref, .e-code { font-size: ${f.h < 28 ? 6 : 7}pt; line-height: 1.1; }
    .e-prix { font-size: ${f.h < 28 ? 10 : 13}pt; font-weight: 800; line-height: 1.1; }
    .e-barre { width: 82%; min-height: 0; flex: 1 1 auto; max-height: ${f.h * 0.42}mm; display: flex; }
    .e-barre svg { width: 100%; height: 100%; }
  `;
  const htmlPlanche = () => `<div class="planche">${"<div class=\"etq vide\"></div>".repeat(vides)}${etiquettes.map(htmlEtiquette).join("")}</div>`;

  const apercuRef = useRef<HTMLDivElement>(null);
  const imprimer = () => {
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) return;
    const page = fmt.planche ? "@page { size: A4; margin: 10mm 0; }" : `@page { size: ${fmt.w}mm ${fmt.h}mm; margin: 0; } .planche { grid-template-columns: ${fmt.w}mm; } .etq { break-after: page; }`;
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Étiquettes</title><style>body{margin:0} ${cssEtq(fmt)} ${page}</style></head><body>${htmlPlanche()}<script>window.onload=function(){window.print();}<\/script></body></html>`);
    w.document.close();
  };

  return (
    <div className="se-page">
      <section className="card">
        <h2 className="se-h">1. Articles</h2>
        <div className="cf-kind etq-mode">
          {([["demande", "À la demande"], ["famille", "Par famille"], ["fournisseur", "Par fournisseur"]] as const).map(([k, l]) => (
            <label key={k} className={mode === k ? "on" : ""}><input type="radio" name="etq-mode" checked={mode === k} onChange={() => setMode(k)} />{l}</label>
          ))}
        </div>
        <div className="se-filtres">
          {mode === "demande" && <input type="search" placeholder="Code, libellé ou code-barres" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un article" autoFocus />}
          {mode === "famille" && (
            <select value={famille} onChange={(e) => setFamille(e.target.value)} aria-label="Famille">
              <option value="">Choisir une famille…</option>
              {familles.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          {mode === "fournisseur" && (
            <select value={fourn} onChange={(e) => setFourn(e.target.value)} aria-label="Fournisseur">
              <option value="">Choisir un fournisseur…</option>
              {fournisseurs.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          <label className="chk se-chk"><input type="checkbox" checked={inactifs} onChange={(e) => setInactifs(e.target.checked)} /><span>Inclure les inactifs</span></label>
          {candidats.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => ajouter(candidats)}>
              Ajouter {mode === "demande" ? "tous les résultats" : `les ${candidats.length} article${s(candidats.length)}`}
            </button>
          )}
        </div>
        {candidats.length > 0 && (
          <div className="se-scroll etq-cand">
            <table className="list se-table">
              <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th>Famille</th><th>Fournisseur</th><th className="num">Prix</th><th className="num">Stock</th><th /></tr></thead>
              <tbody>
                {candidats.map((r) => (
                  <tr key={r.id} onClick={() => ajouter([r])}>
                    <td>{r.sku}</td><td>{r.name}</td><td>{r.code || <span className="muted">—</span>}</td><td>{r.famille}</td><td>{r.fournisseur}</td>
                    <td className="num">{euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                    <td className="num">{liste.some((x) => x.id === r.id) ? <span className="muted">ajouté</span> : <button type="button" className="btn">+ Ajouter</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {mode !== "demande" && ((mode === "famille" && famille) || (mode === "fournisseur" && fourn)) && !candidats.length && <p className="muted">Aucun article pour ce choix.</p>}
      </section>

      <section className="card">
        <h2 className="se-h">2. Étiquettes à imprimer <span className="badge">{total} étiquette{s(total)}</span></h2>
        <div className="se-actions">
          <span>Quantité par article :</span>
          <input className="etq-qte" inputMode="numeric" value={qteDef} onChange={(e) => setQteDef(e.target.value)} disabled={selonStock} aria-label="Quantité par article" />
          <label className="chk se-chk"><input type="checkbox" checked={selonStock} onChange={(e) => setSelonStock(e.target.checked)} /><span>Selon le stock</span></label>
          <button type="button" className="btn" onClick={appliquerQte} disabled={!liste.length}>Appliquer à toute la liste</button>
          {liste.length > 0 && <button type="button" className="btn" onClick={() => setListe([])}>Vider la liste</button>}
        </div>
        {liste.length ? (
          <div className="se-scroll">
            <table className="list se-table">
              <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th className="num">Prix</th><th className="num">Stock</th><th className="num">Étiquettes</th><th /></tr></thead>
              <tbody>
                {liste.map((x) => {
                  const r = byId.get(x.id)!;
                  return (
                    <tr key={x.id}>
                      <td>{r.sku}</td><td>{r.name}</td>
                      <td>{r.code ? r.code : <span className="err-txt">aucun</span>}{r.code && !ean13Valide(r.code) && <small className="muted"> (pas EAN 13)</small>}</td>
                      <td className="num">{euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                      <td className="num"><input className="etq-qte" inputMode="numeric" value={x.qte} onChange={(e) => setQte(x.id, e.target.value)} aria-label={`Étiquettes pour ${r.name}`} /></td>
                      <td className="num"><button type="button" className="btn" onClick={() => retirer(x.id)} aria-label={`Retirer ${r.name}`}>Retirer</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Ajoute des articles à l&apos;étape 1.</p>}
        {sansCode > 0 && <p className="err-txt">{sansCode} article{s(sansCode)} sans code-barres EAN 13 : le code est imprimé en clair, sans barres.</p>}
      </section>

      <section className="card">
        <h2 className="se-h">3. Modèle et aperçu</h2>
        <div className="etq-modele">
          <select value={modele.format} onChange={(e) => majModele({ ...modele, format: e.target.value })} aria-label="Format d'étiquette">
            {FORMATS.map((f) => <option key={f.key} value={f.key}>{f.label}</option>)}
          </select>
          {fmt.planche && (
            <label className="etq-debut">Commencer à l&apos;étiquette n°
              <input inputMode="numeric" value={modele.debut} onChange={(e) => majModele({ ...modele, debut: Math.max(1, Math.min(fmt.cols * fmt.rows, Number(e.target.value) || 1)) })} aria-label="Première étiquette" />
            </label>
          )}
          {CONTENUS.map((x) => (
            <label key={x.key} className="chk se-chk"><input type="checkbox" checked={!!c[x.key]} onChange={(e) => majModele({ ...modele, contenu: { ...c, [x.key]: e.target.checked } })} /><span>{x.label}</span></label>
          ))}
        </div>
        {total > 0 ? (
          <>
            <div className="etq-apercu" ref={apercuRef}>
              <style>{cssEtq(fmt).replace(/(^|\})\s*\./g, "$1 .etq-apercu .")}</style>
              <div dangerouslySetInnerHTML={{ __html: `<div class="planche">${"<div class=\"etq vide\"></div>".repeat(vides)}${etiquettes.slice(0, 120).map(htmlEtiquette).join("")}</div>` }} />
            </div>
            {total > 120 && <p className="muted">Aperçu limité aux 120 premières étiquettes ; toutes seront imprimées.</p>}
          </>
        ) : <p className="muted">L&apos;aperçu s&apos;affiche dès qu&apos;une étiquette est prévue.</p>}
        <div className="se-actions se-valider">
          <button type="button" className="btn btn-primary" disabled={!total} onClick={imprimer}>Imprimer {total} étiquette{s(total)}</button>
          {fmt.planche && total > 0 && <span className="muted">{Math.ceil((total + vides) / (fmt.cols * fmt.rows))} planche{s(Math.ceil((total + vides) / (fmt.cols * fmt.rows)))}</span>}
        </div>
      </section>
    </div>
  );
}
