"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Trash2 } from "lucide-react";

import { splitValue, type ValueItem } from "@/lib/valeurs";
type Row = ValueItem & { key: number; used: boolean };

/**
 * Tableau modifiable d'une liste de valeurs : ordre, code, libellé, actif, suppression (si non utilisée),
 * ajout d'une valeur ou d'une liste collée. Envoie `${name}__code`, `${name}__label`, `${name}__active` dans l'ordre.
 */
export function ValuesTable({ name, title, initial, used = [], withCode = true, hint, counts }: { name: string; title?: string; initial: ValueItem[]; used?: string[]; withCode?: boolean; hint?: string; counts?: Record<string, number> }) {
  const usedSet = new Set(used);
  const full = (r: { code: string; label: string }) => (r.code ? `${r.code} - ${r.label}` : r.label);
  const [rows, setRows] = useState<Row[]>(() => initial.map((x, i) => ({ ...x, key: i, used: usedSet.has(x.label) || usedSet.has(full(x)) })));
  const [paste, setPaste] = useState<string | null>(null);
  const next = () => Math.max(0, ...rows.map((r) => r.key)) + 1;
  // Nombre d'articles par valeur (colonne affichée seulement si `counts` est fourni).
  const nb = (r: Row) => (counts?.[full(r)] ?? 0) + (r.code ? counts?.[r.label] ?? 0 : 0);
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const move = (i: number, d: -1 | 1) => setRows((rs) => { const a = [...rs]; const j = i + d; if (j < 0 || j >= a.length) return a; [a[i], a[j]] = [a[j], a[i]]; return a; });
  const add = () => setRows((rs) => [...rs, { key: next(), code: "", label: "", active: true, used: false }]);
  const addMany = () => {
    const existing = new Set(rows.map((r) => r.label.toLowerCase()));
    let k = next();
    const items = (paste ?? "").split(/\r?\n|,(?![^\s])/).map((l) => l.trim()).filter(Boolean).map((l) => (withCode ? splitValue(l) : { code: "", label: l }))
      .filter((x) => x.label && !existing.has(x.label.toLowerCase()) && existing.add(x.label.toLowerCase()));
    setRows((rs) => [...rs, ...items.map((x) => ({ ...x, key: k++, active: true, used: false }))]);
    setPaste(null);
  };

  return (
    <div className="vt">
      <input type="hidden" name={`present_${name}`} value="1" />
      {title && <div className="vt-head"><b>{title}</b><small className="muted">{rows.filter((r) => r.active && r.label).length} valeur(s)</small></div>}
      <div className="vt-scroll">
        <table className="list vt-table">
          <thead><tr><th style={{ width: 64 }}>Ordre</th>{withCode && <th style={{ width: 110 }}>Code</th>}<th>Libellé</th><th style={{ width: 54 }}>Actif</th>{counts && <th className="num" style={{ width: 64 }}>Articles</th>}<th style={{ width: 44 }} /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={r.active ? "" : "off"}>
                <td className="vt-ord">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Monter"><ArrowUp size={14} /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label="Descendre"><ArrowDown size={14} /></button>
                </td>
                {withCode && <td><input name={`${name}__code`} value={r.code} onChange={(e) => set(r.key, { code: e.target.value })} aria-label="Code" /></td>}
                <td>
                  {!withCode && <input type="hidden" name={`${name}__code`} value={r.code} />}
                  <input name={`${name}__label`} value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} aria-label="Libellé" readOnly={r.used} title={r.used ? "Valeur utilisée : son libellé ne peut pas changer" : undefined} />
                </td>
                <td className="num">
                  <input type="hidden" name={`${name}__active`} value={r.active ? "1" : "0"} />
                  <input type="checkbox" checked={r.active} onChange={(e) => set(r.key, { active: e.target.checked })} aria-label="Actif" />
                </td>
                {counts && <td className="num">{nb(r) || ""}</td>}
                <td className="num">
                  <button type="button" className="icon-btn" disabled={r.used} title={r.used ? "Utilisée : désactive-la plutôt" : "Supprimer"} aria-label="Supprimer" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 size={15} /></button>
                </td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={counts ? 6 : 5} className="muted">Aucune valeur.</td></tr>}
          </tbody>
        </table>
      </div>
      {paste !== null && (
        <div className="vt-paste">
          <textarea rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={withCode ? "Une valeur par ligne, ex. :\n001 - Femme\n002 - Homme" : "Une valeur par ligne"} autoFocus aria-label="Valeurs à ajouter" />
          <div className="row"><button type="button" className="btn btn-sm btn-primary" onClick={addMany}>Ajouter ces valeurs</button><button type="button" className="btn btn-sm" onClick={() => setPaste(null)}>Annuler</button></div>
        </div>
      )}
      <div className="vt-foot">
        <button type="button" className="btn btn-sm" onClick={add}><Plus size={15} /> Ajouter<span className="vt-long"> une valeur</span></button>
        {paste === null && <button type="button" className="btn btn-sm" onClick={() => setPaste("")}><ClipboardPaste size={15} /> Coller<span className="vt-long"> une liste</span></button>}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </div>
  );
}

