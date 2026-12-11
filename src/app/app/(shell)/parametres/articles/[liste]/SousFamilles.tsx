"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, Trash2 } from "lucide-react";
import { splitValue } from "@/lib/valeurs";
import { ZoneAjustee } from "@/components/ZoneAjustee";

type Fam = { label: string; value: string; active: boolean };
type Row = { key: number; famille: string; code: string; label: string; active: boolean; n: number };

/**
 * Sous-familles : famille, code, libellé, actif, nombre d'articles. Filtre par famille (les autres lignes restent
 * dans le formulaire, cachées). Une sous-famille utilisée ne change ni de famille ni de libellé et ne se supprime pas.
 */
export function SousFamilles({ familles, initial, ecrire }: { familles: Fam[]; initial: Omit<Row, "key">[]; ecrire: boolean }) {
  const [rows, setRows] = useState<Row[]>(() => initial.map((x, i) => ({ ...x, key: i })));
  const [filtre, setFiltre] = useState("");
  const [paste, setPaste] = useState<string | null>(null);
  const nomFam = new Map(familles.map((f) => [f.label, f.value]));
  const vis = (r: Row) => !filtre || r.famille === filtre;
  const visibles = rows.filter(vis);
  const next = () => Math.max(0, ...rows.map((r) => r.key)) + 1;
  const set = (key: number, p: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...p } : r)));
  const famDefaut = filtre || familles.find((f) => f.active)?.label || familles[0]?.label || "";
  const add = () => setRows((rs) => [...rs, { key: next(), famille: famDefaut, code: "", label: "", active: true, n: 0 }]);
  // Monter / descendre parmi les lignes affichées.
  const move = (key: number, d: -1 | 1) => setRows((rs) => {
    const v = rs.map((r, i) => [r, i] as const).filter(([r]) => vis(r)).map(([, i]) => i);
    const pos = v.findIndex((i) => rs[i].key === key);
    const j = v[pos + d];
    if (pos < 0 || j === undefined) return rs;
    const a = [...rs];
    [a[v[pos]], a[j]] = [a[j], a[v[pos]]];
    return a;
  });
  const addMany = () => {
    const deja = new Set(rows.filter((r) => r.famille === famDefaut).map((r) => r.label.toLowerCase()));
    let k = next();
    const items = (paste ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(splitValue)
      .filter((x) => x.label && !deja.has(x.label.toLowerCase()) && !!deja.add(x.label.toLowerCase()));
    setRows((rs) => [...rs, ...items.map((x) => ({ ...x, key: k++, famille: famDefaut, active: true, n: 0 }))]);
    setPaste(null);
  };
  const nb = visibles.filter((r) => r.label).length;

  return (
    <>
      <div className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field">
          <label htmlFor="sf-filtre">Famille</label>
          <select id="sf-filtre" value={filtre} onChange={(e) => setFiltre(e.target.value)}>
            <option value="">{"<< Toutes >>"}</option>
            {familles.map((f) => <option key={f.label} value={f.label}>{f.value}{f.active ? "" : " (inactive)"}</option>)}
          </select>
        </div>
        <b data-nb={nb}>{nb} sous-famille{nb > 1 ? "s" : ""}</b>
        {ecrire && <button type="button" className="btn btn-sm" onClick={add}><Plus size={15} /> Ajouter</button>}
        {ecrire && paste === null && <button type="button" className="btn btn-sm" onClick={() => setPaste("")}><ClipboardPaste size={15} /> Coller une liste</button>}
        {ecrire && <button className="btn btn-primary">Enregistrer</button>}
      </div>
      {paste !== null && (
        <div className="card vt-paste" style={{ maxWidth: 520 }}>
          <div className="field"><label htmlFor="sf-coller">Famille : {nomFam.get(famDefaut) ?? famDefaut}</label>
            <textarea id="sf-coller" rows={4} value={paste} onChange={(e) => setPaste(e.target.value)} autoFocus aria-label="Sous-familles à ajouter" placeholder={"01 - Baskets\n02 - Bottes"} />
          </div>
          <div className="row"><button type="button" className="btn btn-sm btn-primary" onClick={addMany}>Ajouter ces valeurs</button><button type="button" className="btn btn-sm" onClick={() => setPaste(null)}>Annuler</button></div>
        </div>
      )}
      <ZoneAjustee>
        <table className="list vt-table sf-table">
          <thead><tr><th style={{ width: 64 }}>Ordre</th><th>Famille</th><th style={{ width: 110 }}>Code</th><th>Libellé</th><th style={{ width: 54 }}>Actif</th><th className="num" style={{ width: 64 }}>Articles</th><th style={{ width: 44 }} /></tr></thead>
          <tbody>
            {rows.map((r) => {
              const used = r.n > 0;
              const i = visibles.indexOf(r);
              return (
                <tr key={r.key} hidden={!vis(r)} className={r.active ? "" : "off"}>
                  <td className="vt-ord">
                    <button type="button" onClick={() => move(r.key, -1)} disabled={i <= 0} aria-label="Monter"><ArrowUp size={14} /></button>
                    <button type="button" onClick={() => move(r.key, 1)} disabled={i < 0 || i === visibles.length - 1} aria-label="Descendre"><ArrowDown size={14} /></button>
                  </td>
                  <td>
                    {used ? (
                      <>
                        <input type="hidden" name="sf_famille" value={r.famille} />
                        <select value={r.famille} disabled aria-label="Famille" title="Sous-famille utilisée : sa famille ne peut pas changer"><option value={r.famille}>{nomFam.get(r.famille) ?? r.famille}</option></select>
                      </>
                    ) : (
                      <select name="sf_famille" value={r.famille} onChange={(e) => set(r.key, { famille: e.target.value })} aria-label="Famille">
                        {!nomFam.has(r.famille) && <option value={r.famille}>{r.famille}</option>}
                        {familles.map((f) => <option key={f.label} value={f.label}>{f.value}</option>)}
                      </select>
                    )}
                  </td>
                  <td><input name="sf_code" value={r.code} onChange={(e) => set(r.key, { code: e.target.value })} aria-label="Code" /></td>
                  <td><input name="sf_label" value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} aria-label="Libellé" readOnly={used} title={used ? "Sous-famille utilisée : son libellé ne peut pas changer" : undefined} /></td>
                  <td className="num">
                    <input type="hidden" name="sf_active" value={r.active ? "1" : "0"} />
                    <input type="checkbox" checked={r.active} onChange={(e) => set(r.key, { active: e.target.checked })} aria-label="Actif" />
                  </td>
                  <td className="num">{r.n || ""}</td>
                  <td className="num">
                    <button type="button" className="icon-btn" disabled={used || !ecrire} title={used ? "Utilisée : désactive-la plutôt" : "Supprimer"} aria-label="Supprimer" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Trash2 size={15} /></button>
                  </td>
                </tr>
              );
            })}
            {!visibles.length && <tr><td colSpan={7} className="muted">Aucune sous-famille.</td></tr>}
          </tbody>
        </table>
      </ZoneAjustee>
    </>
  );
}
