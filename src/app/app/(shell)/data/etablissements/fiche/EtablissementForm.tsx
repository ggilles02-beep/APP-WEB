"use client";

import { startTransition, useState } from "react";
import type { Depot, Etablissement } from "@/lib/societe";
import { TYPES_DEPOT } from "@/lib/societe";

type Listes = Record<"civilites" | "formes" | "pays" | "regions" | "nationalites" | "langues" | "zones" | "origines" | "secteurs", string[]>;

function T({ p, n, l, v, type, wide }: { p: Record<string, string>; n: string; l: string; v?: string; type?: string; wide?: boolean }) {
  return (
    <div className={`field ${wide ? "wide" : ""}`}>
      <label htmlFor={`f-${n}`}>{l}</label>
      <input id={`f-${n}`} name={n} type={type} defaultValue={v ?? p[n] ?? ""} />
    </div>
  );
}
function S({ p, n, l, opts, v }: { p: Record<string, string>; n: string; l: string; opts: string[]; v?: string }) {
  const cur = v ?? p[n] ?? "";
  const all = cur && !opts.includes(cur) ? [cur, ...opts] : opts;
  return (
    <div className="field">
      <label htmlFor={`f-${n}`}>{l}</label>
      <select id={`f-${n}`} name={n} defaultValue={cur}>
        <option value="">{"<< Aucun >>"}</option>
        {all.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );
}

/** Fiche établissement, sur le modèle de la fiche client : onglets Général / Informations (dépôts), pied Fermé et date d'ouverture. */
export function EtablissementForm({ e, depots, listes, nextCode, caisses, action }: {
  e: Etablissement | null; depots: Depot[]; listes: Listes; nextCode: string; caisses: string[];
  action: (f: FormData) => Promise<{ error: string } | void>;
}) {
  const [formErr, setFormErr] = useState("");
  // Doublon signalé : le second « Enregistrer » confirme (Paramètres › Société › Gestion des doublons).
  const [doublonOk, setDoublonOk] = useState(false);
  const [tab, setTab] = useState<"general" | "infos">("general");
  const [lignes, setLignes] = useState(() => [...depots, { code: "", name: "", etablissement: "" }]);
  const p = e?.profile ?? {};
  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(async () => { setFormErr(""); const r = await action(fd); if (r?.error) { setFormErr(r.error); setDoublonOk(r.error.startsWith("Doublon possible")); } }); }} className="card cf">
      <input type="hidden" name="doublonOk" value={doublonOk ? "1" : ""} />
      <input type="hidden" name="ancienCode" value={e?.code ?? ""} />
      <div className="cf-top">
        <div className="field cf-code">
          <label htmlFor="f-code">Code établissement</label>
          <input id="f-code" name="code" defaultValue={e?.code ?? ""} placeholder={`Automatique : ${nextCode}`} />
        </div>
      </div>
      <div className="onglets-bloc">
      <div className="tabs" style={{ marginBottom: "1rem" }}>
        <button type="button" className={`tab ${tab === "general" ? "on" : ""}`} onClick={() => setTab("general")}>Général</button>
        <button type="button" className={`tab ${tab === "infos" ? "on" : ""}`} onClick={() => setTab("infos")}>Informations</button>
      </div>

      <div className="cf-cols" hidden={tab !== "general"}>
        <fieldset>
          <legend>Établissement</legend>
          <div className="cf-grid">
            <div className="field wide"><label htmlFor="f-name">Nom (enseigne)</label><input id="f-name" name="name" defaultValue={e?.name ?? ""} required autoFocus={!e} /></div>
            <S p={p} n="legalForm" l="Forme juridique" opts={listes.formes} />
            <S p={p} n="type" l="Type" opts={["Magasin", "Dépôt central", "Restaurant", "Bureau", "Entrepôt", "Atelier", "Autre"]} />
            <T p={p} n="name2" l="Raison sociale" wide />
          </div>
          <legend className="sub">Adresse</legend>
          <div className="cf-grid">
            <T p={p} n="address1" l="Adresse" v={e?.address ?? ""} wide />
            <T p={p} n="address2" l="Complément" wide />
            <T p={p} n="address3" l="Complément (suite)" wide />
            <T p={p} n="zip" l="Code postal" v={e?.zip ?? ""} />
            <T p={p} n="city" l="Ville" v={e?.city ?? ""} />
            <S p={p} n="country" l="Pays" opts={listes.pays} v={p.country ?? (e ? "" : listes.pays[0] ?? "")} />
            {listes.regions.length ? <S p={p} n="region" l="Région" opts={listes.regions} /> : <T p={p} n="region" l="Région" />}
          </div>
        </fieldset>
        <fieldset>
          <legend>Communication</legend>
          <div className="cf-grid">
            <T p={p} n="responsable" l="Responsable" />
            <T p={p} n="phone" l="Téléphone" type="tel" />
            <T p={p} n="mobile" l="Mobile" type="tel" />
            <T p={p} n="email" l="E-mail" type="email" />
            <T p={p} n="website" l="Site internet" wide />
            <T p={p} n="horaires" l="Horaires d'ouverture" wide />
          </div>
          <legend className="sub">Identifiants</legend>
          <div className="cf-grid">
            <T p={p} n="siret" l="Code SIRET" v={e?.siret ?? ""} />
            <T p={p} n="nif" l="N° de TVA intracommunautaire" />
            <T p={p} n="ape" l="Code APE / NAF" />
          </div>
        </fieldset>
      </div>

      <div hidden={tab !== "infos"}>
        <fieldset className="cf">
          <legend>Dépôts (lieux de stockage)</legend>
          <table className="list grille-saisie">
            <thead><tr><th>Code</th><th>Nom du dépôt</th><th>Type</th><th>Caisse</th></tr></thead>
            <tbody>
              {lignes.map((d, i) => (
                <tr key={i}>
                  <td><input name="d_code" aria-label="Code du dépôt" defaultValue={d.code} placeholder={d.code ? "" : "Nouveau"} style={{ width: 110 }} /></td>
                  <td><input name="d_name" aria-label="Nom du dépôt" defaultValue={d.name} onChange={(ev) => { if (i === lignes.length - 1 && ev.target.value) setLignes((l) => [...l, { code: "", name: "", etablissement: "" }]); }} /></td>
                  <td><select name="d_type" aria-label="Type du dépôt" defaultValue={d.type ?? (d.code ? "Magasin" : "Réserve")}>{TYPES_DEPOT.map((t) => <option key={t}>{t}</option>)}</select></td>
                  <td className="muted">{d.caisse ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="field" style={{ maxWidth: 420 }}>
            <label htmlFor="f-stockVisible">Stock visible par les autres établissements</label>
            <select id="f-stockVisible" name="stockVisible" defaultValue={p.stockVisible ?? "oui"}><option value="oui">Oui</option><option value="non">Non (seul cet établissement et le gérant le voient)</option></select>
          </div>
        </fieldset>
        <div className="field" style={{ marginTop: "1rem" }}><label htmlFor="f-notes">Commentaire</label><input id="f-notes" name="notes" defaultValue={p.notes ?? ""} /></div>
        {caisses.length > 0 && <p className="muted">Caisses : {caisses.join(", ")}</p>}
      </div>

      <div className="cf-foot">
        <label className="chk"><input type="checkbox" name="closed" defaultChecked={e?.closed} /><span>Fermé<small>Établissement qui n&apos;est plus en activité</small></span></label>
        <div className="field" style={{ margin: 0 }}><label htmlFor="f-open">Date d&apos;ouverture</label><input id="f-open" name="openedOn" type="date" defaultValue={p.openedOn ?? new Date().toISOString().slice(0, 10)} /></div>
      </div>
      {e && (e.createdAt || e.updatedAt) && (
        <p className="audit">{e.createdAt ? `Créé le ${e.createdAt}${e.createdBy ? ` par ${e.createdBy}` : ""}` : ""}{e.updatedAt ? `${e.createdAt ? " · " : ""}Modifié le ${e.updatedAt}${e.updatedBy ? ` par ${e.updatedBy}` : ""}` : ""}</p>
      )}
      </div>

      {formErr && <p className="err-box" role="alert">⚠ {formErr}</p>}
      <div className="row" style={{ marginTop: ".6rem" }}><button className="btn btn-primary">Enregistrer</button></div>
    </form>
  );
}
