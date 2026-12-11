"use client";

import { useState } from "react";

export type LigneGrille = { key: string; label: string; aide?: string; unite: "eur" | "nb"; niveau?: boolean; valeurs: number[]; historique?: number[] };

const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const lire = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(/ /g, "").replace(",", ".").replace("€", "")); return Number.isFinite(n) ? n : 0; };
const aff = (n: number, u: "eur" | "nb") => (n ? (u === "eur" ? (n / 100).toFixed(0) : String(Math.round(n))) : "");
const fr = (n: number, u: "eur" | "nb") => (u === "eur" ? (n / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }) : Math.round(n).toLocaleString("fr-FR"));

/**
 * Grille de saisie mensuelle des objectifs (une ligne par indicateur, famille ou vendeur).
 * Champs envoyés : « <key>__<mois> » (euros ou nombre). Le total annuel se répartit selon la saisonnalité (poids).
 */
export function GrilleMois({ lignes, poids, nomCles = "cles" }: { lignes: LigneGrille[]; poids: number[]; nomCles?: string }) {
  const [v, setV] = useState<Record<string, string[]>>(() => Object.fromEntries(lignes.map((l) => [l.key, l.valeurs.map((x) => aff(x, l.unite))])));
  const [tot, setTot] = useState<Record<string, string>>({});
  const [pct, setPct] = useState("5");
  const set = (k: string, m: number, x: string) => setV((o) => ({ ...o, [k]: o[k].map((y, i) => (i === m ? x : y)) }));
  const repartir = (l: LigneGrille) => {
    const t = lire(tot[l.key] ?? "");
    if (!t) return;
    setV((o) => ({ ...o, [l.key]: l.niveau ? Array(12).fill(String(Math.round(t))) : poids.map((p) => String(Math.round(t * p))) }));
  };
  const deHisto = (l: LigneGrille) => {
    if (!l.historique) return;
    const c = 1 + lire(pct) / 100;
    setV((o) => ({ ...o, [l.key]: l.historique!.map((h) => aff(Math.round(h * c), l.unite)) }));
  };
  const totalDe = (l: LigneGrille) => { const s = (v[l.key] ?? []).map(lire); return l.niveau ? [...s].reverse().find((x) => x) ?? 0 : s.reduce((a, b) => a + b, 0); };
  return (
    <div className="grille-scroll">
      <div className="row" style={{ gap: ".5rem", margin: ".3rem 0 .6rem", alignItems: "center", flexWrap: "wrap" }}>
        <span className="muted">Reprendre l&apos;historique</span>
        <input value={pct} onChange={(e) => setPct(e.target.value)} inputMode="decimal" style={{ width: 60, textAlign: "right" }} aria-label="Évolution en %" /> %
        <button type="button" className="btn btn-sm" onClick={() => lignes.forEach(deHisto)}>sur toutes les lignes</button>
      </div>
      <table className="list grille-saisie prev-grille">
        <thead>
          <tr><th>Objectif</th>{MOIS.map((m) => <th key={m} className="num">{m}</th>)}<th className="num">Total</th><th>Total annuel à répartir</th></tr>
        </thead>
        <tbody>
          {lignes.map((l) => (
            <tr key={l.key}>
              <td title={l.aide}><input type="hidden" name={nomCles} value={l.key} /><b>{l.label}</b>{l.unite === "eur" && <small className="muted"> €</small>}
                {l.historique && <div><button type="button" className="lien-btn" onClick={() => deHisto(l)} title="Historique de la même période">↺ historique</button></div>}
              </td>
              {Array.from({ length: 12 }, (_, m) => (
                <td key={m} className="num">
                  <input name={`${l.key}__${m}`} value={v[l.key]?.[m] ?? ""} onChange={(e) => set(l.key, m, e.target.value)} inputMode="decimal" aria-label={`${l.label} ${MOIS[m]}`}
                    placeholder={l.historique?.[m] ? aff(l.historique[m], l.unite) : ""} style={{ width: 76, textAlign: "right" }} />
                </td>
              ))}
              <td className="num"><b>{fr(l.unite === "eur" ? totalDe(l) * 100 : totalDe(l), l.unite)}</b></td>
              <td>
                <span className="row" style={{ gap: ".25rem", flexWrap: "nowrap" }}>
                  <input value={tot[l.key] ?? ""} onChange={(e) => setTot((o) => ({ ...o, [l.key]: e.target.value }))} inputMode="decimal" placeholder={l.niveau ? "niveau" : "total"} aria-label={`Total ${l.label}`} style={{ width: 90, textAlign: "right" }} />
                  <button type="button" className="btn btn-sm" onClick={() => repartir(l)} title={l.niveau ? "Même niveau chaque mois" : "Répartir selon la saisonnalité"}>Répartir</button>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
