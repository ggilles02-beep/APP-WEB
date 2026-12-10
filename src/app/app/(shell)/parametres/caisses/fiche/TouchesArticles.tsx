"use client";

import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { ArticleSearch } from "@/components/ArticleSearch";
import type { ArticleRow, SearchConf } from "@/lib/recherche";
import type { PosTouches } from "@/lib/metiers";
import { euros } from "@/lib/money";
import { cleTouches, touchesDe } from "@/lib/touches";
import { affecterCategorie } from "../../actions";

export type ProdTouche = { id: string; name: string; priceCents: number; categoryId: string | null; parentId: string | null };

/**
 * Touches d'articles de l'écran de caisse (GYL 10 déc.) : glisser-déposer pour déplacer, double-clic pour choisir
 * l'article d'une touche (recherche multicritère), articles rangés dans une catégorie = touches créées automatiquement.
 */
export function TouchesArticles(props: {
  categories: { id: string; name: string; color: string }[];
  produits: ProdTouche[];
  rows: ArticleRow[];
  conf: SearchConf;
  initial: Record<string, PosTouches>;
  colonnes: number;
}) {
  const [touches, setTouches] = useState<Record<string, PosTouches>>(props.initial);
  const [produits, setProduits] = useState(props.produits);
  const [cat, setCat] = useState<string>("tout");
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [modal, setModal] = useState<{ mode: "placer"; i: number } | { mode: "affecter" } | null>(null);
  const [msg, setMsg] = useState("");
  const k = cleTouches(cat === "tout" ? null : cat);
  const defauts = useMemo(() => produits.filter((p) => !p.parentId && (cat === "tout" || p.categoryId === cat)), [produits, cat]);
  const liste = touchesDe({ touches }, cat === "tout" ? null : cat, defauts, produits);
  const couleur = (p: ProdTouche) => props.categories.find((c) => c.id === p.categoryId)?.color ?? "#64748b";

  const ecrire = (l: (ProdTouche | null)[], masquer: string[] = [], demasquer: string[] = []) => {
    const m = new Set([...(touches[k]?.masques ?? []), ...masquer]);
    for (const id of demasquer) m.delete(id);
    setTouches({ ...touches, [k]: { ordre: l.map((p) => p?.id ?? null), masques: [...m] } });
  };
  const deplacer = (a: number, b: number) => {
    if (a === b) return;
    const l = [...liste];
    while (l.length <= b) l.push(null);
    [l[a], l[b]] = [l[b], l[a]];
    ecrire(l);
    setSel(b);
  };
  const placer = (i: number, id: string) => {
    const p = produits.find((x) => x.id === id);
    if (!p) return;
    const l = liste.map((x) => (x?.id === id ? null : x));
    while (l.length <= i) l.push(null);
    l[i] = p;
    ecrire(l, [], [id]);
    setSel(i);
  };

  return (
    <fieldset className="ec-touches">
      <legend>Touches articles</legend>
      <input type="hidden" name="touches" value={JSON.stringify(touches)} />
      <div className="ec-cats">
        {[{ id: "tout", name: "Tout", color: "#0c3558" }, ...props.categories].map((c) => (
          <button key={c.id} type="button" className={`ec-cat ${cat === c.id ? "on" : ""}`} style={{ "--cc": c.color } as React.CSSProperties} onClick={() => { setCat(c.id); setSel(null); }}>
            {c.name}{touches[cleTouches(c.id === "tout" ? null : c.id)] ? " ●" : ""}
          </button>
        ))}
      </div>
      <div className="row ec-touches-outils">
        <button type="button" className="btn btn-sm" disabled={sel === null || !liste[sel ?? -1]} onClick={() => { const p = liste[sel!]; if (!p) return; const l = [...liste]; l[sel!] = null; ecrire(l, [p.id]); }}>Vider la touche</button>
        <button type="button" className="btn btn-sm" disabled={sel === null} onClick={() => setModal({ mode: "placer", i: sel! })}>Remplacer…</button>
        <button type="button" className="btn btn-sm" disabled={sel === null || sel >= liste.length} onClick={() => { const p = liste[sel!]; const l = liste.filter((_, j) => j !== sel); ecrire(l, p ? [p.id] : []); setSel(null); }}>Supprimer la touche</button>
        <button type="button" className="btn btn-sm" onClick={() => ecrire([...liste, null])}>+ Touche vide</button>
        {cat !== "tout" && <button type="button" className="btn btn-sm" onClick={() => setModal({ mode: "affecter" })}>+ Articles dans la catégorie</button>}
        <button type="button" className="btn btn-sm" disabled={!touches[k]} onClick={() => { const t = { ...touches }; delete t[k]; setTouches(t); setSel(null); }}>Ordre automatique</button>
        {msg && <span className="ok-inline">{msg}</span>}
      </div>
      <div className="ec-touches-grille" style={{ gridTemplateColumns: `repeat(${props.colonnes}, minmax(0, 1fr))` }}>
        {[...liste, null].map((p, i) => (
          <div
            key={`${i}-${p?.id ?? "v"}`}
            className={`ec-touche ${p ? "" : "vide"} ${sel === i ? "sel" : ""} ${i === liste.length ? "fin" : ""}`}
            style={p ? ({ "--cc": couleur(p) } as React.CSSProperties) : undefined}
            draggable={!!p}
            data-i={i}
            title={p ? p.name : "Double-clic pour choisir un article"}
            onClick={() => setSel(i)}
            onDoubleClick={() => { setSel(i); setModal({ mode: "placer", i }); }}
            onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const a = drag ?? Number(e.dataTransfer.getData("text/plain")); setDrag(null); if (Number.isFinite(a)) deplacer(a, i); }}
          >
            {p ? <><b>{p.name}</b><small>{euros(p.priceCents)}</small></> : <span>{i === liste.length ? "+" : ""}</span>}
          </div>
        ))}
      </div>

      {modal && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setModal(null)}>
          <div className="modal pos-search-win" role="dialog" aria-modal="true" aria-label="Choisir un article">
            <div className="modal-head">
              <h2>{modal.mode === "placer" ? `Article de la touche ${modal.i + 1}` : `Ranger des articles dans « ${props.categories.find((c) => c.id === cat)?.name} »`}</h2>
              <button type="button" className="icon-btn" onClick={() => setModal(null)} aria-label="Fermer"><X size={20} /></button>
            </div>
            <ArticleSearch rows={props.rows} conf={props.conf} mode="caisse" autoFocus
              onPick={async (r) => {
                if (modal.mode === "placer") { placer(modal.i, r.id); setModal(null); return; }
                const res = await affecterCategorie(r.id, cat);
                if (!res.ok) return;
                setProduits(produits.map((p) => (p.id === r.id ? { ...p, categoryId: cat } : p)));
                const t = touches[k];
                if (t) setTouches({ ...touches, [k]: { ordre: t.ordre.includes(r.id) ? t.ordre : [...t.ordre, r.id], masques: (t.masques ?? []).filter((x) => x !== r.id) } });
                setMsg(`« ${r.name} » rangé dans la catégorie.`);
              }} />
          </div>
        </div>
      )}
    </fieldset>
  );
}
