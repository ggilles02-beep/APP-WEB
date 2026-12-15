"use client";

import { useEffect, useRef, useState } from "react";

type Item = { valeur: string; code: string; detail: string };

/**
 * Recherche assistée (GYL 12 déc.) : client, fournisseur ou article.
 * En tapant, la liste se filtre à chaque caractère (débuts d'abord, puis le reste, sans tenir compte des accents ni de la casse).
 * La valeur envoyée est le texte du champ : choisir une proposition le remplace, taper librement reste possible.
 */
export function RechercheAssistee({ type, name, defaultValue = "", placeholder, id, largeur = "11rem", ariaLabel, soumettre = true }: {
  type: "client" | "fournisseur" | "article"; name: string; defaultValue?: string; placeholder?: string; id?: string; largeur?: string; ariaLabel?: string; soumettre?: boolean;
}) {
  const [val, setVal] = useState(defaultValue);
  const [items, setItems] = useState<Item[]>([]);
  const [ouvert, setOuvert] = useState(false);
  const [cur, setCur] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const champ = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  const delai = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Délai de frappe : une seule requête quand la saisie s'arrête (la dernière réponse seule compte).
  const charger = (q: string) => {
    const n = ++seq.current;
    if (delai.current) clearTimeout(delai.current);
    delai.current = setTimeout(() => lancer(q, n), q ? 150 : 0);
  };
  const lancer = (q: string, n: number) => {
    fetch(`/app/recherche?type=${type}&q=${encodeURIComponent(q)}`).then((r) => (r.ok ? r.json() : [])).then((l: Item[]) => { if (n === seq.current) { setItems(l); setCur(-1); } }).catch(() => {});
  };
  useEffect(() => {
    const fermer = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOuvert(false); };
    document.addEventListener("mousedown", fermer);
    return () => document.removeEventListener("mousedown", fermer);
  }, []);
  const choisir = (i: Item) => {
    setVal(i.valeur); setOuvert(false);
    if (champ.current) champ.current.value = i.valeur;
    if (soumettre) setTimeout(() => champ.current?.form?.requestSubmit(), 0);
  };
  return (
    <div className="recherche-assistee" ref={ref} style={{ width: largeur }}>
      <input ref={champ} id={id} name={name} value={val} placeholder={placeholder} aria-label={ariaLabel} autoComplete="off" role="combobox" aria-expanded={ouvert}
        onChange={(e) => { setVal(e.target.value); setOuvert(true); charger(e.target.value); }}
        onFocus={() => { setOuvert(true); charger(val); }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOuvert(true); setCur((c) => Math.min(c + 1, items.length - 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setCur((c) => Math.max(c - 1, 0)); }
          else if (e.key === "Enter" && ouvert && cur >= 0 && items[cur]) { e.preventDefault(); choisir(items[cur]); }
          else if (e.key === "Escape") setOuvert(false);
        }} />
      {ouvert && items.length > 0 && (
        <ul className="ra-liste" role="listbox">
          {items.map((i, k) => (
            <li key={i.valeur + i.code} role="option" aria-selected={k === cur} className={k === cur ? "actif" : ""} onMouseDown={(e) => { e.preventDefault(); choisir(i); }}>
              {i.code && <span className="ra-code">{i.code}</span>}<span className="ra-nom">{i.valeur}</span>{i.detail && <span className="ra-det">{i.detail}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
