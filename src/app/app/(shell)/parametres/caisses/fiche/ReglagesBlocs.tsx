"use client";

import { useState, type ReactNode } from "react";
import { BLOCS, type Bloc, type Champ } from "@/lib/reglages-caisse";
import type { CaissePrefs } from "@/lib/metiers";

type Valeur = boolean | string | number;

/** Blocs de réglages d'un onglet de la fiche caisse, décrits par le catalogue (lib/reglages-caisse.ts). */
export function ReglagesBlocs({ onglet, prefs, colonne, modeles, ids, avant, apres }: { onglet: string; prefs: Pick<CaissePrefs, "reglages">; colonne?: 0 | 1; modeles?: Record<string, { v: string; l: string }[]>; ids?: string[]; avant?: Record<string, ReactNode>; apres?: Record<string, ReactNode> }) {
  const blocs = BLOCS.filter((b) => b.onglet === onglet && (colonne === undefined || b.colonne === colonne) && (!ids || ids.includes(b.id)));
  const tous = BLOCS.filter((b) => b.onglet === onglet).flatMap((b) => b.champs);
  const [vals, setVals] = useState<Record<string, Valeur>>(() => Object.fromEntries(tous.map((c) => [c.cle, prefs.reglages?.[c.cle] ?? c.def ?? (c.type === "bool" ? false : "")])));
  const set = (cle: string, v: Valeur) => setVals((x) => ({ ...x, [cle]: v }));
  const actif = (c: Champ) => { if (!c.dep) return true; const v = vals[c.dep]; return typeof v === "number" ? v > 0 && v < 100 : v === true; };
  return (
    <>
      <input type="hidden" name={`rg_present_${onglet}`} value="1" />
      {blocs.map((b: Bloc) => (
        <section key={b.id} className={`pf-bloc pf-b-${b.id}`}>
          <h3 className="se-sub">{b.titre}</h3>
          {avant?.[b.id]}
          {b.champs.map((c) => c.type === "bool" ? (
            <label key={c.cle} className={`chk${c.dep ? " pf-sous" : ""}`}>
              <input type="checkbox" name={`rg_${c.cle}`} checked={vals[c.cle] === true} disabled={!actif(c)} onChange={(e) => set(c.cle, e.target.checked)} />
              <span>{c.label}</span>
            </label>
          ) : (
            <div key={c.cle} className={`field pf-ligne${c.dep ? " pf-sous" : ""}`}>
              <label htmlFor={`rg_${c.cle}`}>{c.label}</label>
              {c.type === "select" ? (
                <select id={`rg_${c.cle}`} name={`rg_${c.cle}`} value={String(vals[c.cle])} disabled={!actif(c)} onChange={(e) => set(c.cle, e.target.value)}>
                  {(c.options ?? (c.modeles ? modeles?.[c.modeles] : undefined) ?? []).map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
                </select>
              ) : c.type === "number" ? (
                <input id={`rg_${c.cle}`} name={`rg_${c.cle}`} type="number" min={0} max={c.max} value={Number(vals[c.cle])} disabled={!actif(c)} onChange={(e) => set(c.cle, Number(e.target.value))} />
              ) : (
                <input id={`rg_${c.cle}`} name={`rg_${c.cle}`} value={String(vals[c.cle])} disabled={!actif(c)} onChange={(e) => set(c.cle, e.target.value)} maxLength={200} />
              )}
            </div>
          ))}
          {apres?.[b.id]}
        </section>
      ))}
    </>
  );
}
