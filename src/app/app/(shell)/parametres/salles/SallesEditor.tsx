"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { Salle } from "@/lib/salle";

type Row = { key: number; nom: string; tables: { key: number; code: string; places: number }[] };

/** Salles et tables : nom de la salle, numéro et nombre de places de chaque table, ajout de plusieurs tables d'un coup. */
export function SallesEditor({ initial }: { initial: Salle[] }) {
  let k = 1;
  const [rows, setRows] = useState<Row[]>(() => initial.map((s) => ({ key: k++, nom: s.nom, tables: s.tables.map((t) => ({ key: k++, code: t.code, places: t.places })) })));
  const nk = () => Math.floor(Math.random() * 1e9);
  const set = (key: number, f: (r: Row) => Row) => setRows((rs) => rs.map((r) => (r.key === key ? f(r) : r)));
  const nextCode = () => {
    const nums = rows.flatMap((r) => r.tables.map((t) => Number(t.code))).filter((n) => Number.isFinite(n));
    return (nums.length ? Math.max(...nums) : 0) + 1;
  };
  return (
    <div className="salles-ed">
      {rows.map((r) => (
        <div key={r.key} className="salles-card">
          <input type="hidden" name="s_idx" value={r.key} />
          <div className="row" style={{ alignItems: "flex-end" }}>
            <div className="field" style={{ flex: 1, margin: 0 }}><label>Salle</label><input name={`s${r.key}_nom`} value={r.nom} onChange={(e) => set(r.key, (x) => ({ ...x, nom: e.target.value }))} aria-label="Nom de la salle" /></div>
            <button type="button" className="icon-btn" title="Supprimer la salle" aria-label="Supprimer la salle" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 size={17} /></button>
          </div>
          <div className="salles-tables">
            {r.tables.map((t) => (
              <span key={t.key} className="salles-t">
                <input name={`s${r.key}_t`} value={t.code} onChange={(e) => set(r.key, (x) => ({ ...x, tables: x.tables.map((y) => (y.key === t.key ? { ...y, code: e.target.value } : y)) }))} aria-label="Numéro de table" />
                <input name={`s${r.key}_p`} type="number" min={1} max={40} value={t.places} onChange={(e) => set(r.key, (x) => ({ ...x, tables: x.tables.map((y) => (y.key === t.key ? { ...y, places: Number(e.target.value) } : y)) }))} aria-label="Places" title="Places" />
                <button type="button" onClick={() => set(r.key, (x) => ({ ...x, tables: x.tables.filter((y) => y.key !== t.key) }))} aria-label={`Retirer la table ${t.code}`}>×</button>
              </span>
            ))}
          </div>
          <div className="row">
            <button type="button" className="btn btn-sm" onClick={() => { const n = nextCode(); set(r.key, (x) => ({ ...x, tables: [...x.tables, { key: nk(), code: String(n), places: 4 }] })); }}><Plus size={15} /> Ajouter une table</button>
            <button type="button" className="btn btn-sm" onClick={() => { const n = nextCode(); set(r.key, (x) => ({ ...x, tables: [...x.tables, ...Array.from({ length: 5 }, (_, i) => ({ key: nk(), code: String(n + i), places: 4 }))] })); }}>+ 5 tables</button>
          </div>
        </div>
      ))}
      <button type="button" className="btn btn-sm" onClick={() => setRows((rs) => [...rs, { key: nk(), nom: "Nouvelle salle", tables: [] }])}><Plus size={15} /> Ajouter une salle</button>
    </div>
  );
}
