"use client";

import { useEffect, useRef, useState } from "react";

type Type = "client" | "fournisseur";
type Item = { valeur: string; code: string; detail: string };
const TITRES: Record<Type, string> = { client: "Fichier des clients", fournisseur: "Fichier des fournisseurs" };

/** Type de fichier à ouvrir selon le champ (double-clic, GYL 12 déc.). */
function typeDe(el: HTMLInputElement): Type | null {
  if (el.readOnly || el.disabled || el.type === "hidden") return null;
  const liste = el.getAttribute("list") ?? "";
  if (liste === "suppliers" || el.name === "supplier" || el.name === "fournisseur") return "fournisseur";
  if (el.id === "n-client" || el.name === "client" || el.name === "customer") return "client";
  return null;
}

/**
 * Double-clic dans un champ Client ou Fournisseur : fenêtre de recherche et de sélection ; le choix revient dans le champ.
 * Un seul écouteur pour toute l'application.
 */
export function DoubleClicFichiers() {
  const [ouvert, setOuvert] = useState<{ type: Type; champ: HTMLInputElement } | null>(null);
  const [liste, setListe] = useState<{ champ: HTMLSelectElement; titre: string; options: { valeur: string; libelle: string }[] } | null>(null);
  useEffect(() => {
    const f = (e: MouseEvent) => {
      const el = e.target;
      // Établissement ou dépôt : fenêtre de choix (liste déjà limitée par les droits côté serveur).
      if (el instanceof HTMLSelectElement && /etab|etablissement|depot/i.test(`${el.name} ${el.id}`) && !el.disabled) {
        const options = [...el.options].filter((o) => o.value !== "" || o.text).map((o) => ({ valeur: o.value, libelle: o.text }));
        setListe({ champ: el, titre: /depot/i.test(`${el.name} ${el.id}`) ? "Dépôts" : "Établissements", options });
        return;
      }
      if (!(el instanceof HTMLInputElement)) return;
      const type = typeDe(el);
      if (type) setOuvert({ type, champ: el });
    };
    document.addEventListener("dblclick", f);
    return () => document.removeEventListener("dblclick", f);
  }, []);
  if (liste) return <FenetreListe titre={liste.titre} options={liste.options} onFermer={() => setListe(null)}
    onChoix={(v) => { liste.champ.value = v; liste.champ.dispatchEvent(new Event("change", { bubbles: true })); setListe(null); }} />;
  if (!ouvert) return null;
  return <Fenetre type={ouvert.type} depart={ouvert.champ.value} onFermer={() => { ouvert.champ.focus(); setOuvert(null); }}
    onChoix={(v) => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      set?.call(ouvert.champ, v);
      ouvert.champ.dispatchEvent(new Event("input", { bubbles: true }));
      ouvert.champ.dispatchEvent(new Event("change", { bubbles: true }));
      ouvert.champ.focus(); setOuvert(null);
    }} />;
}

function Fenetre({ type, depart, onChoix, onFermer }: { type: Type; depart: string; onChoix: (v: string) => void; onFermer: () => void }) {
  const [q, setQ] = useState(depart);
  const [items, setItems] = useState<Item[]>([]);
  const [cur, setCur] = useState(0);
  const seq = useRef(0);
  useEffect(() => {
    const n = ++seq.current;
    fetch(`/app/recherche?type=${type}&q=${encodeURIComponent(q)}&n=300`).then((r) => (r.ok ? r.json() : [])).then((l: Item[]) => { if (n === seq.current) { setItems(l); setCur(0); } }).catch(() => {});
  }, [q, type]);
  return (
    <div className="grille-dim-fond" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="grille-dim card" role="dialog" aria-label={TITRES[type]} style={{ width: "min(640px, 94vw)" }} onKeyDown={(e) => { if (e.key === "Escape") onFermer(); }}>
        <div className="row"><b>{TITRES[type]}</b><span className="spacer" /><span className="muted">{items.length} résultat(s)</span></div>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={type === "client" ? "Nom, prénom ou code" : "Nom du fournisseur"} aria-label="Recherche"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setCur((c) => Math.min(c + 1, items.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setCur((c) => Math.max(c - 1, 0)); }
            else if (e.key === "Enter" && items[cur]) { e.preventDefault(); onChoix(items[cur].valeur); }
          }} />
        <div className="grille-dim-zone">
          <table className="list">
            <thead><tr>{type === "client" && <th>Code</th>}<th>Nom</th>{type === "client" && <th>Ville</th>}</tr></thead>
            <tbody>
              {items.map((i, k) => (
                <tr key={i.valeur + i.code} className="ligne-clic" style={k === cur ? { background: "#eef2ff" } : undefined} onClick={() => setCur(k)} onDoubleClick={() => onChoix(i.valeur)}>
                  {type === "client" && <td>{i.code}</td>}<td>{i.valeur}</td>{type === "client" && <td className="muted">{i.detail}</td>}
                </tr>
              ))}
              {!items.length && <tr><td colSpan={3} className="muted">Aucun résultat.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="row"><span className="spacer" />
          <button type="button" className="btn" onClick={onFermer}>Annuler</button>
          <button type="button" className="btn btn-primary" disabled={!items[cur]} onClick={() => items[cur] && onChoix(items[cur].valeur)}>Choisir</button>
        </div>
      </div>
    </div>
  );
}

function FenetreListe({ titre, options, onChoix, onFermer }: { titre: string; options: { valeur: string; libelle: string }[]; onChoix: (v: string) => void; onFermer: () => void }) {
  const [q, setQ] = useState("");
  const n = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const vues = options.filter((o) => !q || n(o.libelle).includes(n(q)));
  return (
    <div className="grille-dim-fond" onMouseDown={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div className="grille-dim card" role="dialog" aria-label={titre} style={{ width: "min(520px, 94vw)" }} onKeyDown={(e) => { if (e.key === "Escape") onFermer(); }}>
        <div className="row"><b>{titre}</b><span className="spacer" /><span className="muted">{vues.length} résultat(s)</span></div>
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher" aria-label="Recherche" onKeyDown={(e) => { if (e.key === "Enter" && vues.length === 1) onChoix(vues[0].valeur); }} />
        <div className="grille-dim-zone">
          <table className="list"><tbody>
            {vues.map((o) => <tr key={o.valeur} className="ligne-clic" onDoubleClick={() => onChoix(o.valeur)} onClick={() => onChoix(o.valeur)}><td>{o.libelle}</td></tr>)}
            {!vues.length && <tr><td className="muted">Aucun résultat.</td></tr>}
          </tbody></table>
        </div>
        <div className="row"><span className="spacer" /><button type="button" className="btn" onClick={onFermer}>Annuler</button></div>
      </div>
    </div>
  );
}
