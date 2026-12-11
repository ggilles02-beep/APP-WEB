"use client";

import { useState } from "react";
import type { Depot, Etablissement } from "@/lib/societe";

/** Établissement de la caisse, dépôts utilisables (parmi ceux de l'établissement) et dépôt par défaut (GYL 10 déc.). */
export function DepotsCaisse({ etablissements, depots, etab0, utilisables0, defaut0, caisse }: { etablissements: Etablissement[]; depots: Depot[]; etab0: string; utilisables0: string[]; defaut0: string; caisse: string }) {
  const [etab, setEtab] = useState(etab0);
  const siens = depots.filter((d) => d.etablissement === etab);
  const [coches, setCoches] = useState<string[]>(utilisables0);
  const [defaut, setDefaut] = useState(defaut0);
  const [creer, setCreer] = useState(false);
  const propre = siens.some((d) => d.caisse === caisse);
  const choisis = siens.filter((d) => coches.includes(d.code) || d.code === defaut);
  const def = choisis.some((d) => d.code === defaut) ? defaut : siens[0]?.code ?? "";
  return (
    <>
      <div className="field"><label htmlFor="etablissement">Établissement</label>
        <select id="etablissement" name="etablissement" value={etab} onChange={(e) => { const v = e.target.value; setEtab(v); const d = depots.find((x) => x.etablissement === v); setCoches(d ? [d.code] : []); setDefaut(d?.code ?? ""); }}>
          {etablissements.map((e) => <option key={e.code} value={e.code}>{e.name}</option>)}
        </select>
      </div>
      <div className="field span2 dc-depots"><label>Dépôts utilisables</label>
        <div className="row" style={{ gap: ".2rem .9rem" }}>
          {siens.map((d) => (
            <label key={d.code} className="chk" style={{ margin: 0, padding: 0 }}>
              <input type="checkbox" name="depots" value={d.code} checked={coches.includes(d.code) || d.code === def} disabled={d.code === def}
                onChange={(e) => setCoches((x) => (e.target.checked ? [...x, d.code] : x.filter((y) => y !== d.code)))} />
              <span>{d.name} <small className="muted" style={{ display: "inline" }}>{d.code}{d.type ? ` · ${d.type}` : ""}</small></span>
            </label>
          ))}
          {!propre && <label className="chk" style={{ margin: 0, padding: 0 }}><input type="checkbox" name="creerDepot" checked={creer} onChange={(e) => setCreer(e.target.checked)} /><span>Créer le dépôt propre à cette caisse</span></label>}
        </div>
      </div>
      <div className="field"><label htmlFor="depot">Dépôt par défaut</label>
        <select id="depot" name="depot" value={def} onChange={(e) => setDefaut(e.target.value)}>
          {choisis.map((d) => <option key={d.code} value={d.code}>{d.name}</option>)}
          {creer && <option value="__nouveau">Dépôt de la caisse (à créer)</option>}
        </select>
      </div>
    </>
  );
}
