"use client";

import { useState } from "react";
import { ZoneAjustee } from "@/components/ZoneAjustee";

type Ligne = { code: string; nom: string; symbole: string; decimales: number; active: boolean; caisse: boolean; taux?: number; tenue: boolean };
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Toutes les devises, avec recherche ; les lignes filtrées restent dans le formulaire (cachées). */
export function DevisesListe({ lignes, ecrire }: { lignes: Ligne[]; ecrire: boolean }) {
  const [q, setQ] = useState("");
  const [seules, setSeules] = useState(false);
  const [act, setAct] = useState<Record<string, boolean>>(Object.fromEntries(lignes.map((l) => [l.code, l.active])));
  const qn = norm(q.trim());
  const nb = Object.values(act).filter(Boolean).length;
  return (
    <>
      <div className="card row filtres" style={{ width: "fit-content", flexWrap: "nowrap" }}>
        <div className="field"><label htmlFor="dq">Recherche</label><input id="dq" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code ou nom" style={{ width: "12rem" }} /></div>
        <label className="chk"><input type="checkbox" checked={seules} onChange={(e) => setSeules(e.target.checked)} /><span>Devises utilisées seulement</span></label>
        <b data-actives={nb}>{nb} utilisée{nb > 1 ? "s" : ""} sur {lignes.length}</b>
        {ecrire && <button className="btn btn-primary">Enregistrer</button>}
      </div>
      <ZoneAjustee>
      <table className="list">
        <thead><tr><th>Code</th><th>Devise</th><th>Symbole</th><th className="num">Décimales</th><th>Utilisée</th><th>Acceptée en caisse</th><th className="num">Taux</th></tr></thead>
        <tbody>
          {lignes.map((l) => {
            const vis = (!seules || act[l.code]) && (!qn || norm(`${l.code} ${l.nom}`).includes(qn));
            return (
              <tr key={l.code} hidden={!vis}>
                <td><b>{l.code}</b></td>
                <td>{l.nom}{l.tenue && <span className="badge" style={{ marginLeft: ".35rem" }}>Devise de tenue</span>}</td>
                <td>{l.symbole}</td>
                <td className="num">{l.decimales}</td>
                <td><input type="checkbox" name="active" value={l.code} aria-label={`Utiliser ${l.code}`} checked={!!act[l.code] || l.tenue} disabled={l.tenue || !ecrire} onChange={(e) => setAct({ ...act, [l.code]: e.target.checked })} /></td>
                <td><input type="checkbox" name="caisse" value={l.code} aria-label={`${l.code} en caisse`} defaultChecked={l.caisse} disabled={!ecrire || (!act[l.code] && !l.tenue)} /></td>
                <td className="num">{l.tenue ? "1" : l.taux ? String(l.taux).replace(".", ",") : ""}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </ZoneAjustee>
    </>
  );
}
