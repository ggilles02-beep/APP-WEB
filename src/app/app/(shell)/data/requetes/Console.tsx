"use client";

import { useActionState, useRef, useState } from "react";
import { deverrouiller, lancer } from "./actions";
import type { Resultat } from "@/lib/requetes";

export function Deverrouillage() {
  const [err, action, enCours] = useActionState(deverrouiller, null);
  return (
    <form action={action} className="card row" style={{ gap: ".6rem", alignItems: "center", maxWidth: 560 }}>
      <label htmlFor="rq-mdp" style={{ margin: 0 }}>Mot de passe</label>
      <input id="rq-mdp" name="password" type="password" required autoFocus autoComplete="current-password" style={{ flex: 1 }} />
      <button className="btn btn-primary" disabled={enCours}>Déverrouiller 15 min</button>
      {err && <span className="err-txt" role="alert">{err}</span>}
    </form>
  );
}

const cellule = (v: unknown) => (v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v));

export function Console({ tables, historique }: { tables: { table: string; colonnes: string[] }[]; historique: { quand: string; qui: string; texte: string }[] }) {
  const [res, action, enCours] = useActionState<Resultat | null, FormData>(lancer, null);
  const [mode, setMode] = useState<"lecture" | "ecriture">("lecture");
  const [ouverte, setOuverte] = useState<string | null>(null);
  const zone = useRef<HTMLTextAreaElement>(null);
  const inserer = (t: string) => {
    const z = zone.current;
    if (!z) return;
    const a = z.selectionStart ?? z.value.length;
    z.value = z.value.slice(0, a) + t + z.value.slice(z.selectionEnd ?? a);
    z.focus();
    z.selectionStart = z.selectionEnd = a + t.length;
  };
  const csv = () => {
    if (!res?.ok) return;
    const esc = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const txt = [res.colonnes.map(esc).join(";"), ...res.lignes.map((l) => l.map((v) => esc(cellule(v))).join(";"))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + txt], { type: "text/csv;charset=utf-8" }));
    a.download = "requete.csv";
    a.click();
  };
  return (
    <div className="rq">
      <aside className="rq-tables card">
        {tables.map((t) => (
          <div key={t.table}>
            <button type="button" className="rq-t" onClick={() => setOuverte(ouverte === t.table ? null : t.table)} onDoubleClick={() => inserer(t.table)} title="Double-clic : insérer le nom">{t.table}</button>
            {ouverte === t.table && <div className="rq-cols">{t.colonnes.map((c) => <button type="button" key={c} onClick={() => inserer(c)}>{c}</button>)}</div>}
          </div>
        ))}
      </aside>
      <div className="rq-main">
        <form action={action} className={`card rq-form ${mode === "ecriture" ? "rq-ecriture" : ""}`}>
          <textarea ref={zone} name="sql" rows={6} spellCheck={false} placeholder="select code, name, email from tiers where type = 'fournisseur' order by name" aria-label="Requête SQL"
            onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") (e.currentTarget.form as HTMLFormElement).requestSubmit(); }} />
          <div className="row" style={{ gap: ".7rem", alignItems: "center" }}>
            <label className="chk" style={{ margin: 0 }}><input type="radio" name="mode" value="lecture" checked={mode === "lecture"} onChange={() => setMode("lecture")} /><span>Lecture seule</span></label>
            <label className="chk" style={{ margin: 0 }}><input type="radio" name="mode" value="ecriture" checked={mode === "ecriture"} onChange={() => setMode("ecriture")} /><span>Écriture</span></label>
            {mode === "ecriture" && <input name="confirme" placeholder="Tape MODIFIER" aria-label="Confirmation du mode écriture" style={{ width: "9rem" }} autoComplete="off" />}
            <span className="spacer" />
            <span className="muted" style={{ fontSize: ".8rem" }}>Ctrl + Entrée</span>
            <button className={`btn ${mode === "ecriture" ? "btn-danger" : "btn-primary"}`} disabled={enCours}>{enCours ? "En cours…" : mode === "ecriture" ? "Exécuter et enregistrer" : "Exécuter"}</button>
          </div>
        </form>
        {res && !res.ok && <p className="error" role="alert">{res.erreur}</p>}
        {res?.ok && (
          <>
            <div className="row" style={{ margin: ".3rem 0", gap: ".6rem" }}>
              <span className="ok" style={{ margin: 0 }}>{res.commande} · {res.touchees != null ? `${res.touchees} ligne(s) touchée(s)` : `${res.total.toLocaleString("fr-FR")} ligne(s)${res.tronque ? ` (${res.lignes.length} affichées)` : ""}`} · {res.ms} ms</span>
              <span className="spacer" />
              {res.colonnes.length > 0 && <button type="button" className="btn btn-sm" onClick={csv}>Exporter (CSV)</button>}
            </div>
            {res.colonnes.length > 0 && (
              <div className="grille-scroll rq-res">
                <table className="list">
                  <thead><tr>{res.colonnes.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
                  <tbody>{res.lignes.map((l, i) => <tr key={i}>{l.map((v, j) => <td key={j} title={cellule(v).length > 60 ? cellule(v).slice(0, 500) : undefined}>{cellule(v).slice(0, 120)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
          </>
        )}
        <details className="rq-hist">
          <summary>Journal des requêtes ({historique.length})</summary>
          <table className="list">
            <tbody>{historique.map((h, i) => <tr key={i}><td>{h.quand}</td><td>{h.qui}</td><td className="rq-txt">{h.texte}</td></tr>)}</tbody>
          </table>
        </details>
      </div>
    </div>
  );
}
