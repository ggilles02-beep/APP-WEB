"use client";

import { useState } from "react";

type D = { code: string; name: string; etablissement: string; etabName: string; central: boolean };

/** Établissement et dépôt émetteurs, établissement et dépôt récepteurs (GYL 10 déc.) : les dépôts suivent l'établissement choisi. */
export function LieuxTransfert({ depots, de0, vers0 }: { depots: D[]; de0?: string; vers0?: string }) {
  const etabs = [...new Map(depots.map((d) => [d.etablissement, d.etabName])).entries()];
  const etabDe = (c?: string) => depots.find((d) => d.code === c)?.etablissement ?? "";
  const [eDe, setEDe] = useState(etabDe(de0));
  const [eVers, setEVers] = useState(etabDe(vers0));
  const [de, setDe] = useState(de0 ?? "");
  const [vers, setVers] = useState(vers0 ?? "");
  const choixEtab = (v: string, set: (x: string) => void, setDep: (x: string) => void) => {
    set(v);
    const l = depots.filter((d) => d.etablissement === v);
    setDep(l.length === 1 ? l[0].code : "");
  };
  const liste = (e: string, autre: string) => depots.filter((d) => (!e || d.etablissement === e) && d.code !== autre);
  return (
    <>
      <input type="hidden" name="info_etab" value={eDe} />
      <div className="field"><label htmlFor="etabDe">Établissement émetteur</label>
        <select id="etabDe" value={eDe} onChange={(e) => choixEtab(e.target.value, setEDe, setDe)}>
          <option value="">— Choisir —</option>{etabs.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
        </select></div>
      <div className="field"><label htmlFor="de">Dépôt émetteur</label>
        <select id="de" name="de" value={de} required onChange={(e) => { setDe(e.target.value); setEDe(etabDe(e.target.value)); }}>
          <option value="">— Choisir —</option>{liste(eDe, vers).map((d) => <option key={d.code} value={d.code}>{d.code} · {d.name}{d.central ? " · central" : ""}</option>)}
        </select></div>
      <div className="field"><label htmlFor="etabVers">Établissement récepteur</label>
        <select id="etabVers" value={eVers} onChange={(e) => choixEtab(e.target.value, setEVers, setVers)}>
          <option value="">— Choisir —</option>{etabs.map(([c, n]) => <option key={c} value={c}>{c} · {n}</option>)}
        </select></div>
      <div className="field"><label htmlFor="vers">Dépôt récepteur</label>
        <select id="vers" name="vers" value={vers} required onChange={(e) => { setVers(e.target.value); setEVers(etabDe(e.target.value)); }}>
          <option value="">— Choisir —</option>{liste(eVers, de).map((d) => <option key={d.code} value={d.code}>{d.code} · {d.name}{d.central ? " · central" : ""}</option>)}
        </select></div>
    </>
  );
}
