"use client";

import { useState } from "react";
import { Copy } from "lucide-react";
import { PARTIES_CAISSE, type PartieCaisse } from "@/lib/dupliquer-caisse";
import { dupliquerCaisse } from "../../actions";

type C = { code: string; label: string; etab: string; ecran: string };

export function DuplicationCaisse({ caisses, source: source0 }: { caisses: C[]; source: string }) {
  const [source, setSource] = useState(source0);
  const [parties, setParties] = useState<PartieCaisse[]>(PARTIES_CAISSE.map((p) => p.k));
  const [cibles, setCibles] = useState<string[]>([]);
  const [confirmer, setConfirmer] = useState(false);
  const autres = caisses.filter((c) => c.code !== source);
  const bascule = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  const nom = (code: string) => { const c = caisses.find((x) => x.code === code); return c ? `${c.code} · ${c.label}` : code; };

  return (
    <form action={dupliquerCaisse} className="dup-caisse">
      <input type="hidden" name="source" value={source} />
      {parties.map((p) => <input key={p} type="hidden" name="parties" value={p} />)}
      {cibles.map((c) => <input key={c} type="hidden" name="cibles" value={c} />)}
      {confirmer && <input type="hidden" name="confirme" value="on" />}
      <div className="dup-cols">
        <fieldset className="card">
          <legend>Caisse modèle</legend>
          <select aria-label="Caisse modèle" style={{ minWidth: "max-content" }} value={source} onChange={(e) => { setSource(e.target.value); setCibles((l) => l.filter((x) => x !== e.target.value)); setConfirmer(false); }}>
            {caisses.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.label}{c.etab ? ` (${c.etab})` : ""}</option>)}
          </select>
          <div className="dup-parties">
            <label className="chk-inline"><input type="checkbox" checked={parties.length === PARTIES_CAISSE.length} onChange={(e) => { setParties(e.target.checked ? PARTIES_CAISSE.map((p) => p.k) : []); setConfirmer(false); }} /> <b>Tout</b></label>
            {PARTIES_CAISSE.map((p) => (
              <label key={p.k} className="chk-inline"><input type="checkbox" name="_p" value={p.k} checked={parties.includes(p.k)} onChange={() => { setParties(bascule(parties, p.k)); setConfirmer(false); }} /> {p.label}</label>
            ))}
          </div>
        </fieldset>
        <fieldset className="card">
          <legend>Caisses à paramétrer</legend>
          <table className="list">
            <thead><tr>
              <th><input type="checkbox" aria-label="Toutes les caisses" checked={autres.length > 0 && cibles.length === autres.length} onChange={(e) => { setCibles(e.target.checked ? autres.map((c) => c.code) : []); setConfirmer(false); }} /></th>
              <th>Code</th><th>Intitulé</th><th>Établissement</th><th>Écran</th>
            </tr></thead>
            <tbody>
              {autres.map((c) => (
                <tr key={c.code}>
                  <td><input type="checkbox" name="_c" value={c.code} aria-label={`Caisse ${c.code}`} checked={cibles.includes(c.code)} onChange={() => { setCibles(bascule(cibles, c.code)); setConfirmer(false); }} /></td>
                  <td><b>{c.code}</b></td><td>{c.label}</td><td>{c.etab}</td><td>{c.ecran}</td>
                </tr>
              ))}
              {!autres.length && <tr><td colSpan={5} className="muted">Aucune autre caisse</td></tr>}
            </tbody>
          </table>
        </fieldset>
      </div>
      {!confirmer ? (
        <div className="row">
          <button type="button" className="btn btn-primary" disabled={!parties.length || !cibles.length} onClick={() => setConfirmer(true)}><Copy size={15} /> Dupliquer</button>
        </div>
      ) : (
        <div className="dup-confirme" role="alert">
          <span>
            Remplacer <b>{PARTIES_CAISSE.filter((p) => parties.includes(p.k)).map((p) => p.label).join(", ")}</b> de{" "}
            <b>{cibles.map(nom).join(", ")}</b> par ceux de <b>{nom(source)}</b> ?
          </span>
          <button className="btn btn-danger">Confirmer</button>
          <button type="button" className="btn" onClick={() => setConfirmer(false)}>Annuler</button>
        </div>
      )}
    </form>
  );
}
