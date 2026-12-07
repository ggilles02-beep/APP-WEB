"use client";

import { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";

type G = { code: string; label: string; dim: number; n?: number };
type Row = { key: number; code: string; label: string; grilles: string[]; used: boolean };

/** Tableau des masques de dimensions : code, libellé, grilles croisées (dans l'ordre), une grille par dimension. */
export function MasquesTable({ initial, grilles, noms, max, used = [] }: { initial: { code: string; label: string; grilles: string[] }[]; grilles: G[]; noms: string[]; max: number; used?: string[] }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((m, i) => ({ ...m, key: i, used: used.includes(m.code) })));
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const label = (c: string) => grilles.find((g) => g.code === c);
  return (
    <div className="vt">
      <input type="hidden" name="present_masques" value="1" />
      <div className="vt-scroll" style={{ maxHeight: "none" }}>
        <table className="list vt-table">
          <thead><tr><th style={{ width: 130 }}>Code</th><th style={{ width: 200 }}>Libellé</th><th>Grilles croisées</th><th className="num">Combinaisons max</th><th style={{ width: 44 }} /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const dimsUsed = new Set(r.grilles.map((c) => label(c)?.dim));
              const offer = grilles.filter((g) => !r.grilles.includes(g.code) && !dimsUsed.has(g.dim));
              const total = r.grilles.reduce((n, c) => n * (label(c)?.n ?? 1), 1);
              return (
                <tr key={r.key}>
                  <td><input type="hidden" name="m_idx" value={r.key} /><input name="m_code" value={r.code} onChange={(e) => set(r.key, { code: e.target.value.toUpperCase() })} readOnly={r.used} aria-label="Code du masque" /></td>
                  <td><input name="m_label" value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} aria-label="Libellé du masque" /></td>
                  <td>
                    <div className="mq-grilles">
                      {r.grilles.map((c, i) => (
                        <span key={c} className="mq-chip">
                          <input type="hidden" name={`m${r.key}_g`} value={c} />
                          {i > 0 && <b className="mq-x">×</b>}
                          {label(c)?.label ?? c} <small className="muted">({noms[(label(c)?.dim ?? 1) - 1]})</small>
                          {!r.used && <button type="button" onClick={() => set(r.key, { grilles: r.grilles.filter((x) => x !== c) })} aria-label={`Retirer ${c}`}><X size={12} /></button>}
                        </span>
                      ))}
                      {!r.used && r.grilles.length < max && offer.length > 0 && (
                        <select value="" onChange={(e) => e.target.value && set(r.key, { grilles: [...r.grilles, e.target.value] })} aria-label="Ajouter une grille">
                          <option value="">+ grille…</option>
                          {offer.map((g) => <option key={g.code} value={g.code}>{g.label} ({noms[g.dim - 1]})</option>)}
                        </select>
                      )}
                    </div>
                  </td>
                  <td className="num muted">{r.grilles.length ? total : "—"}</td>
                  <td className="num"><button type="button" className="icon-btn" disabled={r.used} title={r.used ? "Masque utilisé par des articles" : "Supprimer"} aria-label="Supprimer le masque" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 size={15} /></button></td>
                </tr>
              );
            })}
            {!rows.length && <tr><td colSpan={5} className="muted">Aucun masque.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="vt-foot">
        <button type="button" className="btn btn-sm" onClick={() => setRows((rs) => [...rs, { key: Math.max(0, ...rs.map((x) => x.key)) + 1, code: "", label: "", grilles: [], used: false }])}><Plus size={15} /> Ajouter un masque</button>
      </div>
      <p className="hint">Un masque croise jusqu&apos;à {max} grilles, une par dimension. Un masque utilisé par des articles garde son code et ses grilles.</p>
    </div>
  );
}
