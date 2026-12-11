"use client";

import { useState } from "react";

/**
 * Choix d'une, plusieurs ou toutes les valeurs d'un critère : liste déroulante à cases (même présentation que le choix
 * des établissements). Envoie `name` = valeurs séparées par « | » (vide = toutes).
 */
export function ChoixMulti({ label, name, options, value }: { label: string; name: string; options: { v: string; l?: string }[]; value: string[] }) {
  const [sel, setSel] = useState<string[]>(value.filter((c) => options.some((o) => o.v === c)));
  const tous = !sel.length;
  const nom = (v: string) => options.find((o) => o.v === v)?.l ?? v;
  const libelle = tous ? "Tous" : sel.length === 1 ? nom(sel[0]) : `${sel.length} choisis`;
  return (
    <div className="field">
      <label>{label}</label>
      <details className="choix-etab">
        <summary aria-label={label} title={tous ? "Tous" : sel.map(nom).join(", ")}>{libelle}</summary>
        <div className="choix-etab-liste">
          <label className="chk"><input type="checkbox" checked={tous} onChange={() => setSel([])} /><span>Tous</span></label>
          {options.map((o) => (
            <label key={o.v} className="chk">
              <input type="checkbox" value={o.v} checked={sel.includes(o.v)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, o.v] : s.filter((x) => x !== o.v)))} />
              <span>{o.l ?? o.v}</span>
            </label>
          ))}
          {!options.length && <span className="muted">Aucune valeur</span>}
        </div>
      </details>
      <input type="hidden" name={name} value={sel.join("|")} />
    </div>
  );
}
