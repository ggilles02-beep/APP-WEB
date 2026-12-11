"use client";

import { useState } from "react";

/**
 * Choix d'un, plusieurs ou tous les établissements (GYL 10 déc.) : liste déroulante à cases.
 * Envoie `name` = codes séparés par des virgules (vide = tous).
 */
export function ChoixEtablissements({ options, value, name = "etab" }: { options: { code: string; name: string }[]; value: string[]; name?: string }) {
  const [sel, setSel] = useState<string[]>(value.filter((c) => options.some((o) => o.code === c)));
  const tous = !sel.length || sel.length === options.length;
  const libelle = tous ? "Tous" : sel.length === 1 ? `${sel[0]} · ${options.find((o) => o.code === sel[0])?.name ?? ""}` : `${sel.length} établissements`;
  return (
    <div className="field">
      <label>Établissement</label>
      <details className="choix-etab">
        <summary aria-label="Établissements" title={tous ? "Tous les établissements" : sel.join(", ")}>{libelle}</summary>
        <div className="choix-etab-liste">
          <label className="chk"><input type="checkbox" checked={tous} onChange={() => setSel([])} /><span>Tous</span></label>
          {options.map((o) => (
            <label key={o.code} className="chk">
              <input type="checkbox" value={o.code} checked={!tous && sel.includes(o.code)}
                onChange={(e) => setSel((s) => (e.target.checked ? [...(tous ? [] : s), o.code] : s.filter((x) => x !== o.code)))} />
              <span>{o.code} · {o.name}</span>
            </label>
          ))}
        </div>
      </details>
      <input type="hidden" name={name} value={tous ? "" : sel.join(",")} />
    </div>
  );
}
