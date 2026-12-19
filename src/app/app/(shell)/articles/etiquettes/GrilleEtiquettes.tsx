"use client";

import { useState } from "react";
import { Trash2 } from "lucide-react";
import { GrilleDimensions } from "@/components/GrilleDimensions";
import { ArticleCell } from "@/components/ArticleCell";
import { DimSelects } from "@/components/DimSelects";
import { navTableur } from "@/components/tableur";
import { useMenuLigne } from "@/components/MenuLigne";
import { useOrdreColonnes } from "@/components/useOrdreColonnes";
import { euros } from "@/lib/money";
import { hasDimCrit, matchDims, type DimCrit, type DimOpts } from "@/lib/dimcrit";
import type { EtqRow } from "./EtiquettesForm";

type Ligne = { id: string; qte: number };

/**
 * Étiquettes « À la demande » (GYL 11 déc.) : même grille de saisie que les pièces d'achat et de vente
 * (code article ou code-barres, recherche, colonnes déplaçables, Entrée / flèches, ajout par dimension),
 * avec le nombre d'étiquettes par ligne.
 */
export function GrilleEtiquettes({ rows, liste, setListe, qteDe, dimOpts, enPromo }: {
  rows: EtqRow[]; liste: Ligne[]; setListe: (l: Ligne[]) => void; qteDe: (r: EtqRow) => number; dimOpts?: DimOpts; enPromo: (r: EtqRow) => boolean;
}) {
  const col = useOrdreColonnes();
  // Clic droit sur une ligne : supprimer (insérer ou dupliquer n'a pas de sens, la liste est un cumul par article).
  const { ouvrir, menu } = useMenuLigne(true, {
    supprimer: (i) => { if (i < liste.length) setListe(liste.filter((_, j) => j !== i)); },
  });
  // Grille d'un article générique (code générique saisi ou choisi dans le fichier) : une ligne par case remplie.
  const [grille, setGrille] = useState<{ id: string; sku: string; name: string } | null>(null);
  const insererGrille = (qtys: Record<string, string>) => {
    let l2 = [...liste];
    for (const [id, v] of Object.entries(qtys)) {
      const q = Math.round(Number(v.replace(",", ".")) || 0); if (q <= 0) continue;
      const k = l2.findIndex((x) => x.id === id);
      l2 = k >= 0 ? l2.map((x, j) => (j === k ? { ...x, qte: x.qte + q } : x)) : [...l2, { id, qte: q }];
    }
    setListe(l2); setGrille(null);
  };
  const [vides, setVides] = useState(liste.length ? 10 : 30);
  const [dc, setDc] = useState<DimCrit>({});
  // Génération des lignes vides : changée à chaque saisie pour que la cellule article reparte vide.
  const [gen, setGen] = useState(0);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const choix = rows.map((r) => ({ id: r.id, name: r.dims ? `${r.name} ${r.dims}` : r.name, sku: r.sku, ean: r.code || null, codes: r.codes, stock: r.stock, ...(r.gen ? { gen: r.gen, dim: r.dim } : {}) }));
  const dimOn = hasDimCrit(dc);
  const offre = dimOn ? rows.filter((r) => matchDims(r.dim, dc)) : [];
  const poser = (i: number, id: string) => {
    if (i < liste.length) {
      if (!id) { setListe(liste.filter((_, j) => j !== i)); return; }
      const autre = liste.findIndex((x, j) => j !== i && x.id === id);
      if (autre >= 0) { setListe(liste.filter((_, j) => j !== i).map((x) => (x.id === id ? { ...x, qte: x.qte + liste[i].qte } : x))); return; }
      setListe(liste.map((x, j) => (j === i ? { ...x, id } : x)));
      return;
    }
    if (!id) return;
    const r = byId.get(id); if (!r) return;
    setGen(gen + 1);
    const deja = liste.findIndex((x) => x.id === id);
    setListe(deja >= 0 ? liste.map((x, j) => (j === deja ? { ...x, qte: x.qte + Math.max(1, qteDe(r)) } : x)) : [...liste, { id, qte: qteDe(r) }]);
    if (i >= liste.length + vides - 3) setVides(vides + 5);
  };
  const setQte = (i: number, v: string) => setListe(liste.map((x, j) => (j === i ? { ...x, qte: Math.max(0, Math.min(999, Math.round(Number(v) || 0))) } : x)));
  const ajouterTous = () => {
    const deja = new Set(liste.map((x) => x.id));
    setListe([...liste, ...offre.filter((r) => !deja.has(r.id)).map((r) => ({ id: r.id, qte: qteDe(r) }))]);
  };
  const lignes: (Ligne | null)[] = [...liste, ...Array.from({ length: vides }, () => null)];
  return (
    <div className="lines-ed etq-grille">
      {menu}
      {grille && dimOpts && (
        <GrilleDimensions titre={`${grille.sku} · ${grille.name}`} noms={dimOpts.noms} ordre={dimOpts.vals}
          enfants={rows.filter((r) => r.gen?.id === grille.id && r.dim).map((r) => ({ id: r.id, dimVals: r.dim!.dimVals, stock: r.stock, pa: "" }))}
          onValider={insererGrille} onFermer={() => setGrille(null)} />
      )}
      {dimOpts?.actif && (
        <details className="lines-dim-pli" open={dimOn || undefined}>
          <summary>Ajouter par dimension</summary>
          <div className="lines-dim">
            <DimSelects opts={dimOpts} values={dc} idPrefix="ed" onChange={(k, v) => setDc((x) => ({ ...x, [k]: v }))} />
            {dimOn && <button type="button" className="btn btn-sm" onClick={ajouterTous} disabled={!offre.length}>Ajouter les {offre.length} article(s) correspondant(s)</button>}
          </div>
        </details>
      )}
      <div className="grille-scroll etq-grille-scroll">
        <table className="list grille-saisie tableur" ref={col.ref} onKeyDown={navTableur}>
          <thead>
            <tr><th className="tb-ind">{col.perso && <button type="button" className="col-reset" onClick={col.retablir} title="Ordre des colonnes par défaut" aria-label="Ordre des colonnes par défaut">↺</button>}</th><th className="tb-code">Code article</th><th>Description</th><th>Code-barres</th><th className="num">Prix</th><th className="num">Stock</th><th className="num">Étiquettes</th><th className="tb-del" /></tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => {
              const r = l ? byId.get(l.id) : undefined;
              return (
                <tr key={l ? `l${l.id}` : `v${gen}-${i}`} data-ligne={i} onContextMenu={(e) => { if (l) ouvrir(e, i); }}>
                  <td className="tb-ind">{i + 1}</td>
                  <td className="tb-code"><ArticleCell code autoFocus={i === 0 && !liste.length} products={choix} value={l?.id ?? ""} onChange={(id) => poser(i, id)} onGenerique={dimOpts?.actif ? (g) => setGrille(g) : undefined} dimOpts={dimOpts} /></td>
                  <td className="tb-desc">{r ? <>{r.name}{r.dims ? <small className="muted"> {r.dims}</small> : null}</> : ""}</td>
                  <td>{r ? (r.code || <span className="err-txt">aucun</span>) : ""}</td>
                  <td className="num">{r ? (enPromo(r) ? <><s className="muted">{euros(r.priceCents)}</s> <b>{euros(r.promoCents!)}</b></> : euros(r.priceCents)) : ""}</td>
                  <td className="num">{r ? r.stock ?? "—" : ""}</td>
                  <td className="num">{l ? <input className="qty-in" inputMode="numeric" value={l.qte} onChange={(e) => setQte(i, e.target.value)} aria-label={`Étiquettes pour ${r?.name ?? ""}`} /> : <input className="qty-in" disabled aria-label="Étiquettes" />}</td>
                  <td className="num tb-del">{l && <button type="button" className="icon-btn" aria-label="Retirer la ligne" tabIndex={-1} onClick={() => setListe(liste.filter((_, j) => j !== i))}><Trash2 size={14} /></button>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grille-actions">
        <button type="button" className="btn btn-sm" onClick={() => setVides(vides + 10)}>+ 10 lignes</button>
        <span className="muted">{liste.length} article(s) saisi(s)</span>
      </div>
    </div>
  );
}
