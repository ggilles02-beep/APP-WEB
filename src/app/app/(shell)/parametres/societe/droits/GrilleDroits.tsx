"use client";

import { useState } from "react";
import { cleRubrique, NIVEAUX, type Niveau } from "@/lib/droits";

type Mod = { key: string; label: string; items: { label: string; href: string; section: string }[] };

/** Grille module > rubrique : un niveau par module, que chaque rubrique peut changer. */
export function GrilleDroits({ mods, modules, rubriques, lecture }: { mods: Mod[]; modules: Record<string, Niveau>; rubriques: Record<string, Niveau>; lecture: boolean }) {
  const init: Record<string, Niveau> = {};
  for (const m of mods) for (const i of m.items) { const k = `${m.key}:${cleRubrique(i.href)}`; init[k] = rubriques[k] ?? modules[m.key] ?? "aucun"; }
  const [mv, setMv] = useState<Record<string, Niveau>>(Object.fromEntries(mods.map((m) => [m.key, modules[m.key] ?? "aucun"])));
  const [rv, setRv] = useState(init);
  const [ouvert, setOuvert] = useState<Record<string, boolean>>({});
  const choixModule = (mk: string, n: Niveau) => {
    setMv({ ...mv, [mk]: n });
    const next = { ...rv };
    for (const k of Object.keys(next)) if (k.startsWith(mk + ":")) next[k] = n;
    setRv(next);
  };
  const radios = (name: string, val: Niveau, onChange: (n: Niveau) => void) =>
    NIVEAUX.map((n) => (
      <td key={n.key} className="dr-c">
        <input type="radio" name={name} value={n.key} checked={val === n.key} onChange={() => onChange(n.key)} disabled={lecture} aria-label={n.label} title={n.aide} />
      </td>
    ));
  return (
    <table className="list dr-grille">
      <thead>
        <tr><th>Module / rubrique</th>{NIVEAUX.map((n) => <th key={n.key} className="dr-c" title={n.aide}>{n.label}</th>)}</tr>
      </thead>
      {mods.map((m) => {
        const diff = m.items.filter((i) => rv[`${m.key}:${cleRubrique(i.href)}`] !== mv[m.key]).length;
        let sec = "";
        const seen = new Set<string>();
        return (
          <tbody key={m.key}>
            <tr className="dr-mod">
              <th>
                <button type="button" className="dr-tog" onClick={() => setOuvert({ ...ouvert, [m.key]: !ouvert[m.key] })} aria-expanded={!!ouvert[m.key]}>
                  {ouvert[m.key] ? "▾" : "▸"} {m.label}
                </button>
                <small className="muted"> {m.items.length} rubrique{m.items.length > 1 ? "s" : ""}{diff ? `, ${diff} réglée${diff > 1 ? "s" : ""} à part` : ""}</small>
              </th>
              {radios(`m:${m.key}`, mv[m.key], (n) => choixModule(m.key, n))}
            </tr>
            {m.items.map((i) => {
              const k = `${m.key}:${cleRubrique(i.href)}`;
              if (seen.has(k)) return null;
              seen.add(k);
              const titre = i.section !== sec ? (sec = i.section) : "";
              return (
                <tr key={k} className={`dr-rub${ouvert[m.key] ? "" : " dr-cache"}${rv[k] !== mv[m.key] ? " dr-diff" : ""}`}>
                  <td>{titre && <span className="dr-sec">{titre} · </span>}{i.label}</td>
                  {radios(`r:${k}`, rv[k], (n) => setRv({ ...rv, [k]: n }))}
                </tr>
              );
            })}
          </tbody>
        );
      })}
    </table>
  );
}
