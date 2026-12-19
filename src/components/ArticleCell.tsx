"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import type { DimOpts } from "@/lib/dimcrit";
import { FichierArticles } from "@/components/FichierArticles";

export type ArticleChoix = { id: string; name: string; sku: string | null; ean?: string | null; codes?: string[]; stock?: number | null; info?: string; gen?: { id: string; sku: string; name: string } };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const libelle = (p: ArticleChoix) => `${p.sku ? `${p.sku} · ` : ""}${p.name}`;
const codeDe = (p: ArticleChoix) => p.sku || p.ean || p.name;

/**
 * Zone article d'une ligne de pièce (saisie à la ligne, GYL) : on tape le code article ou le code-barres puis Entrée
 * (ou Tab), ou on clique dans la zone pour rechercher l'article par code, code-barres ou libellé.
 * Après le choix, le curseur passe à la quantité de la même ligne.
 */
export function ArticleCell({ products, value, onChange, label = "Article", code = false, autoFocus = false, onGenerique, onSelection, dimOpts }: { products: ArticleChoix[]; value: string; onChange: (id: string, parCode?: boolean) => void | boolean; label?: string; code?: boolean; autoFocus?: boolean; onGenerique?: (g: { id: string; sku: string; name: string }) => void; onSelection?: (ids: string[]) => void; dimOpts?: DimOpts }) {
  // Grille tableur : la cellule montre le code article (la désignation est dans la colonne suivante).
  const aff = (p: ArticleChoix) => (code ? codeDe(p) : libelle(p));
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const courant = byId.get(value);
  const [txt, setTxt] = useState(courant ? aff(courant) : "");
  const [ouvert, setOuvert] = useState(false);
  const [sel, setSel] = useState(0);
  const [err, setErr] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const [fichier, setFichier] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const tape = useRef(false);
  const ambigu = useRef(false);
  useEffect(() => { if (!tape.current) setTxt(courant ? aff(courant) : ""); }, [courant]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);

  const q = norm(tape.current ? txt : "");
  const liste = useMemo(() => {
    if (!q) return products.slice(0, 60);
    const exact: ArticleChoix[] = [], debut: ArticleChoix[] = [], dedans: ArticleChoix[] = [];
    for (const p of products) {
      const codes = [p.sku ?? "", p.ean ?? "", ...(p.codes ?? [])].map(norm).filter(Boolean);
      if (codes.includes(q)) exact.push(p);
      else if (codes.some((c) => c.startsWith(q)) || norm(p.name).startsWith(q)) debut.push(p);
      else if (norm(`${p.name} ${codes.join(" ")}`).includes(q)) dedans.push(p);
    }
    return [...exact, ...debut, ...dedans].slice(0, 60);
  }, [q, products]);

  const placer = () => {
    const r = ref.current?.getBoundingClientRect();
    if (r) setPos({ left: r.left, top: r.bottom + 2, width: Math.max(r.width, 380) });
  };
  const choisir = (p: ArticleChoix, parCode = false) => {
    tape.current = false; ambigu.current = false;
    setTxt(aff(p)); setOuvert(false); setErr(false);
    // Retour « false » : la ligne existait déjà, sa quantité a été augmentée ; la cellule se vide pour le scan suivant.
    if (onChange(p.id, parCode) === false) { setTxt(""); setTimeout(() => ref.current?.focus(), 0); return; }
    // Curseur sur la quantité de la même ligne.
    setTimeout(() => { const q = ref.current?.closest("tr")?.querySelector<HTMLInputElement>("input[name=line_qty]"); q?.focus(); q?.select(); }, 0);
  };
  // Code exact (article, code-barres, autre code) : choisi directement.
  const valider = () => {
    if (!tape.current) return false;
    const v = norm(txt);
    if (!v) { tape.current = false; onChange(""); setErr(false); return false; }
    // Le code article est partagé par les articles dimensionnés d'un générique : plusieurs résultats → on montre la liste.
    const exacts = products.filter((p) => [p.sku ?? "", p.ean ?? "", ...(p.codes ?? [])].some((c) => norm(c) === v));
    // Les déclinaisons portent parfois le code du générique lui-même : toutes les réponses sont de la même famille → grille.
    if (exacts.length > 1 && onGenerique && exacts[0].gen && exacts.every((p) => p.gen?.id === exacts[0].gen!.id) && norm(exacts[0].gen!.sku) === v) {
      tape.current = false; setTxt(""); setOuvert(false); setErr(false); onGenerique(exacts[0].gen!); return true;
    }
    if (exacts.length === 1) { choisir(exacts[0], true); return true; }
    // Code d'un article générique : la grille de ses articles dimensionnés s'ouvre.
    if (!exacts.length && onGenerique) {
      const g = products.find((p) => p.gen && norm(p.gen.sku) === v)?.gen;
      if (g) { tape.current = false; setTxt(""); setOuvert(false); setErr(false); onGenerique(g); return true; }
    }
    if (exacts.length > 1) { ambigu.current = true; setSel(0); placer(); setOuvert(true); return false; }
    if (liste.length === 1) { choisir(liste[0]); return true; }
    setErr(true); placer(); setOuvert(true);
    return false;
  };

  return (
    <span className="art-cell">
      <input
        ref={ref} value={txt} aria-label={label} placeholder={code ? undefined : "Code, code-barres ou recherche…"} autoComplete="off"
        className={err ? "art-err" : undefined}
        onFocus={(e) => { e.target.select(); setSel(0); if (!code) { placer(); setOuvert(true); } }}
        onClick={() => { placer(); setOuvert(true); }}
        onDoubleClick={() => { setOuvert(false); setFichier(true); }}
        onChange={(e) => { tape.current = true; ambigu.current = false; setTxt(e.target.value); setSel(0); setErr(false); placer(); setOuvert(true); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOuvert(true); setSel((s) => Math.min(s + 1, liste.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
          else if (e.key === "Escape") { setOuvert(false); }
          else if (e.key === "Enter") {
            e.preventDefault();
            if (tape.current && !ambigu.current) { valider(); return; }
            if (liste[sel]) choisir(liste[sel]);
          } else if (e.key === "Tab" && tape.current && !ambigu.current) { if (!valider()) e.preventDefault(); }
        }}
        onBlur={() => setTimeout(() => {
          setOuvert(false);
          if (tape.current) { const v = norm(txt); const ex = v ? products.filter((p) => [p.sku ?? "", p.ean ?? "", ...(p.codes ?? [])].some((c) => norm(c) === v)) : []; if (ex.length === 1) choisir(ex[0]); else if (!v) { tape.current = false; onChange(""); } else setErr(true); }
        }, 150)}
      />
      <Search size={14} className="art-loupe" aria-hidden />
      {fichier && (
        <FichierArticles products={products} dimOpts={dimOpts} onFermer={() => setFichier(false)}
          onValider={(ids, gen) => { setFichier(false); if (gen && onGenerique) { onGenerique(gen); return; } if (ids.length > 1 && onSelection) { onSelection(ids); return; } const p = byId.get(ids[0]); if (p) choisir(p); }} />
      )}
      {ouvert && pos && (
        <ul className="art-liste" role="listbox" style={{ left: pos.left, top: pos.top, width: pos.width }}>
          {liste.length ? liste.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === sel} className={i === sel ? "on" : undefined} onMouseDown={(e) => { e.preventDefault(); choisir(p); }} onMouseEnter={() => setSel(i)}>
              <b>{p.sku ?? "—"}</b> <span>{p.name}</span>{p.ean && <small> · {p.ean}</small>}{p.stock != null && <small className="muted"> · stock {p.stock}</small>}
            </li>
          )) : <li className="muted">Aucun article pour « {txt} »</li>}
        </ul>
      )}
    </span>
  );
}
