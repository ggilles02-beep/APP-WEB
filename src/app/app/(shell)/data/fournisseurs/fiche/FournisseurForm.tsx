"use client";

import { startTransition, useState } from "react";
import type { Fournisseur } from "@/lib/societe";
import { MODES_REGLEMENT } from "@/lib/negoce";

type Listes = Record<"civilites" | "formes" | "pays" | "regions" | "nationalites" | "langues" | "zones" | "origines" | "secteurs", string[]>;

function T({ p, n, l, v, type, wide }: { p: Record<string, string>; n: string; l: string; v?: string; type?: string; wide?: boolean }) {
  return (
    <div className={`field ${wide ? "wide" : ""}`}>
      <label htmlFor={`f-${n}`}>{l}</label>
      <input id={`f-${n}`} name={n} type={type} defaultValue={v ?? p[n] ?? ""} />
    </div>
  );
}
function S({ p, n, l, opts, v }: { p: Record<string, string>; n: string; l: string; opts: string[] | [string, string][]; v?: string }) {
  const cur = v ?? p[n] ?? "";
  const o = opts.map((x) => (Array.isArray(x) ? x : [x, x])) as [string, string][];
  const all = cur && !o.some(([k]) => k === cur) ? [[cur, cur] as [string, string], ...o] : o;
  return (
    <div className="field">
      <label htmlFor={`f-${n}`}>{l}</label>
      <select id={`f-${n}`} name={n} defaultValue={cur}>
        <option value="">{"<< Aucun >>"}</option>
        {all.map(([k, lab]) => <option key={k} value={k}>{lab}</option>)}
      </select>
    </div>
  );
}

/** Fiche fournisseur, sur le modèle de la fiche client : onglets Général / Informations, pied Fermé, Publipostage, date d'ouverture. */
export function FournisseurForm({
  f, listes, acheteurs, etablissements, nextCode, autoCode, auxAuto, nextAux, delaiPaiementDefaut, choix, action,
}: {
  f: Fournisseur | null;
  listes: Listes;
  acheteurs: string[];
  etablissements: { code: string; name: string }[];
  nextCode: string;
  autoCode: boolean;
  auxAuto: boolean;
  nextAux: string;
  delaiPaiementDefaut: string;
  choix: boolean;
  action: (f: FormData) => Promise<{ error: string } | void>;
}) {
  const [formErr, setFormErr] = useState("");
  // Doublon signalé : le second « Enregistrer » confirme (Paramètres › Société › Gestion des doublons).
  const [doublonOk, setDoublonOk] = useState(false);
  const [tab, setTab] = useState<"general" | "infos">("general");
  const p = f?.profile ?? {};

  return (
    <form onSubmit={(e) => { e.preventDefault(); const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(async () => { setFormErr(""); const r = await action(fd); if (r?.error) { setFormErr(r.error); setDoublonOk(r.error.startsWith("Doublon possible")); } }); }} className="card cf">
      <input type="hidden" name="doublonOk" value={doublonOk ? "1" : ""} />
      <input type="hidden" name="ancienCode" value={f?.code ?? ""} />
      {choix && <input type="hidden" name="choix" value="1" />}
      <div className="cf-top">
        <div className="field cf-code">
          <label htmlFor="f-code">Code fournisseur</label>
          <input id="f-code" name="code" defaultValue={f?.code ?? ""} readOnly={autoCode} required={!autoCode && !f} placeholder={autoCode ? `Automatique : ${nextCode}` : "Saisi à la main, unique"} />
        </div>
        <div className="field cf-code">
          <label htmlFor="f-aux">Code auxiliaire</label>
          <input id="f-aux" name="codeAux" defaultValue={f?.profile?.codeAux ?? ""} readOnly={auxAuto && !!f?.profile?.codeAux} placeholder={auxAuto ? `Automatique : ${nextAux}` : "Compte auxiliaire, unique"} maxLength={15} />
        </div>
      </div>

      <div className="onglets-bloc">
      <div className="tabs" style={{ marginBottom: "1rem" }}>
        <button type="button" className={`tab ${tab === "general" ? "on" : ""}`} onClick={() => setTab("general")}>Général</button>
        <button type="button" className={`tab ${tab === "infos" ? "on" : ""}`} onClick={() => setTab("infos")}>Informations</button>
      </div>

      <div className="cf-cols" hidden={tab !== "general"}>
        <fieldset>
          <legend>Société</legend>
          <div className="cf-grid">
            <S p={p} n="legalForm" l="Forme juridique" opts={listes.formes} />
            <div className="field wide"><label htmlFor="f-name">Raison sociale</label><input id="f-name" name="name" defaultValue={f?.name ?? ""} required autoFocus={!f} /></div>
            <T p={p} n="name2" l="Raison sociale (suite)" wide />
          </div>
          <legend className="sub">Adresse</legend>
          <div className="cf-grid">
            <T p={p} n="address1" l="Adresse" wide />
            <T p={p} n="address2" l="Complément" wide />
            <T p={p} n="address3" l="Complément (suite)" wide />
            <T p={p} n="zip" l="Code postal" />
            <T p={p} n="city" l="Ville" />
            <S p={p} n="country" l="Pays" opts={listes.pays} v={p.country ?? (f ? "" : listes.pays[0] ?? "")} />
            {listes.regions.length ? <S p={p} n="region" l="Région" opts={listes.regions} /> : <T p={p} n="region" l="Région" />}
          </div>
          <div className="cf-grid">
            <div className="field"><label htmlFor="f-email">E-mail</label><input id="f-email" name="email" type="email" defaultValue={f?.email ?? ""} /></div>
            <T p={p} n="website" l="Site internet" />
            <div className="field">
              <label htmlFor="f-etab">Établissement</label>
              <select id="f-etab" name="etablissement" defaultValue={p.etablissement ?? etablissements[0]?.code ?? ""}>
                {etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
              </select>
            </div>
            <T p={p} n="edi" l="Code fournisseur EDI" />
          </div>
        </fieldset>

        <fieldset>
          <legend>Communication</legend>
          <div className="cf-grid">
            <div className="field"><label htmlFor="f-contact">Contact</label><input id="f-contact" name="contact" defaultValue={f?.contact ?? ""} /></div>
            <T p={p} n="contactFonction" l="Fonction du contact" />
            <div className="field"><label htmlFor="f-phone">Téléphone</label><input id="f-phone" name="phone" type="tel" defaultValue={f?.phone ?? ""} /></div>
            <T p={p} n="mobile" l="Mobile" type="tel" />
            <T p={p} n="fax" l="Fax" type="tel" />
            <S p={p} n="language" l="Langue" opts={listes.langues} />
            <S p={p} n="acheteur" l="Acheteur" opts={acheteurs} />
          </div>
          <legend className="sub">Classification</legend>
          <div className="cf-grid">
            <S p={p} n="secteur" l="Secteur d'activité" opts={listes.secteurs} />
            <T p={p} n="numeroClient" l="Notre n° de client chez lui" />
          </div>
          <legend className="sub">Identifiants</legend>
          <div className="cf-grid">
            <T p={p} n="siret" l="Code SIRET" />
            <T p={p} n="nif" l="Code NIF (n° de TVA intracommunautaire)" />
          </div>
        </fieldset>
      </div>

      <div className="cf-cols" hidden={tab !== "infos"}>
        <fieldset>
          <legend>Conditions d&apos;achat</legend>
          <div className="cf-grid">
            <div className="field"><label htmlFor="f-delai">Délai de livraison (jours)</label><input id="f-delai" name="delai" inputMode="numeric" defaultValue={f?.delai ?? ""} /></div>
            <T p={p} n="delaiPaiement" l="Délai de paiement (jours, vide = défaut)" v={p.delaiPaiement ?? (f ? "" : delaiPaiementDefaut)} />
            <S p={p} n="modeReglement" l="Mode de règlement" opts={Object.entries(MODES_REGLEMENT)} />
            <T p={p} n="devise" l="Devise" v={p.devise ?? (f ? "" : "EUR")} />
            <T p={p} n="franco" l="Franco de port (€ HT)" />
            <T p={p} n="minimumCommande" l="Minimum de commande (€ HT)" />
            <T p={p} n="remise" l="Remise habituelle (%)" />
          </div>
        </fieldset>
        <fieldset>
          <legend>Banque</legend>
          <div className="cf-grid">
            <T p={p} n="iban" l="IBAN" wide />
            <T p={p} n="bic" l="BIC" />
          </div>
        </fieldset>
      </div>

      <div className="cf-foot">
        <label className="chk"><input type="checkbox" name="closed" defaultChecked={f?.closed} /><span>Fermé<small>N&apos;est plus proposé dans les commandes et les articles</small></span></label>
        <label className="chk"><input type="checkbox" name="marketing" defaultChecked={f?.marketing} /><span>Publipostage<small>Reçoit nos courriers et e-mails</small></span></label>
        <div className="field" style={{ margin: 0 }}><label htmlFor="f-open">Date d&apos;ouverture</label><input id="f-open" name="openedOn" type="date" defaultValue={p.openedOn ?? new Date().toISOString().slice(0, 10)} /></div>
      </div>
      {f && (f.createdAt || f.updatedAt) && (
        <p className="audit">{f.createdAt ? `Créé le ${f.createdAt}${f.createdBy ? ` par ${f.createdBy}` : ""}` : ""}{f.updatedAt ? `${f.createdAt ? " · " : ""}Modifié le ${f.updatedAt}${f.updatedBy ? ` par ${f.updatedBy}` : ""}` : ""}</p>
      )}
      </div>

      {formErr && <p className="err-box" role="alert">⚠ {formErr}</p>}
      <div className="row" style={{ marginTop: ".6rem" }}><button className="btn btn-primary">{choix && !f ? "Créer et choisir" : "Enregistrer"}</button></div>
    </form>
  );
}
