"use client";

import { startTransition, useState } from "react";
import type { CustomField } from "@/lib/metiers";
import { CustomFieldInputs } from "@/components/CustomFieldInputs";

type Listes = Record<"civilites" | "formes" | "pays" | "regions" | "nationalites" | "langues" | "zones" | "origines" | "secteurs", string[]>;
export type ClientData = {
  id: string;
  code: string;
  kind: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  status: string;
  loyaltyCard: string;
  closed: boolean;
  marketingConsent: boolean;
  consentAt: string;
  profile: Record<string, string>;
  attributes: Record<string, unknown>;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
};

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

/** Fiche client : particulier ou entreprise, onglets Général / Informations (tous les champs sont envoyés). */
export function ClientForm({
  c, listes, commerciaux, etablissements, customFields, autoCode, nextCode, auxAuto, nextAux, action,
}: {
  c: ClientData | null;
  listes: Listes;
  commerciaux: string[];
  etablissements: { code: string; name: string }[];
  customFields: CustomField[];
  autoCode: boolean;
  nextCode?: string;
  auxAuto: boolean;
  nextAux?: string;
  action: (f: FormData) => Promise<{ error: string } | void>;
}) {
  const [kind, setKind] = useState(c?.kind ?? "particulier");
  const [formErr, setFormErr] = useState("");
  // Doublon signalé : le second « Enregistrer » confirme (Paramètres › Société › Gestion des doublons).
  const [doublonOk, setDoublonOk] = useState(false);
  const [tab, setTab] = useState<"general" | "infos">("general");
  const p = c?.profile ?? {};
  const pro = kind === "entreprise";

  return (
    <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter); startTransition(async () => { setFormErr(""); const r = await action(f); if (r?.error) { setFormErr(r.error); setDoublonOk(r.error.startsWith("Doublon possible")); } }); }} className="card cf">
      <input type="hidden" name="doublonOk" value={doublonOk ? "1" : ""} />
      <input type="hidden" name="id" value={c?.id ?? ""} />
      <div className="cf-top">
        <div className="field cf-code">
          <label htmlFor="f-code">Code client</label>
          <input id="f-code" name="code" defaultValue={c?.code ?? ""} readOnly={autoCode} required={!autoCode && !c} placeholder={autoCode ? `Automatique : ${nextCode ?? ""}` : "Saisi à la main, unique"} />
        </div>
        <div className="field cf-code">
          <label htmlFor="f-aux">Code auxiliaire</label>
          <input id="f-aux" name="codeAux" defaultValue={p.codeAux ?? ""} readOnly={auxAuto && !!p.codeAux} placeholder={auxAuto ? `Automatique : ${nextAux ?? ""}` : "Compte auxiliaire, unique"} maxLength={15} />
        </div>
        <div className="cf-kind" role="radiogroup" aria-label="Type de client">
          <label className={!pro ? "on" : ""}><input type="radio" name="kind" value="particulier" checked={!pro} onChange={() => setKind("particulier")} />Client particulier</label>
          <label className={pro ? "on" : ""}><input type="radio" name="kind" value="entreprise" checked={pro} onChange={() => setKind("entreprise")} />Entreprise</label>
        </div>
      </div>

      <div className="onglets-bloc">
      <div className="tabs" style={{ marginBottom: "1rem" }}>
        <button type="button" className={`tab ${tab === "general" ? "on" : ""}`} onClick={() => setTab("general")}>Général</button>
        <button type="button" className={`tab ${tab === "infos" ? "on" : ""}`} onClick={() => setTab("infos")}>Informations</button>
      </div>

      <div className="cf-cols" hidden={tab !== "general"}>
        <fieldset>
          <legend>{pro ? "Société" : "Identité"}</legend>
          {pro ? (
            <div className="cf-grid">
              <S p={p} n="legalForm" l="Forme juridique" opts={listes.formes} />
              <div className="field wide"><label htmlFor="f-name">Raison sociale</label><input id="f-name" name="companyName" defaultValue={pro ? c?.name : ""} required={pro} /></div>
              <T p={p} n="name2" l="Raison sociale (suite)" wide />
            </div>
          ) : (
            <div className="cf-grid">
              <S p={p} n="civilite" l="Civilité" opts={listes.civilites} />
              <div className="field"><label htmlFor="f-last">Nom</label><input id="f-last" name="lastName" defaultValue={p.lastName ?? (pro ? "" : c?.name ?? "")} required={!pro} /></div>
              <T p={p} n="firstName" l="Prénom" />
              <T p={p} n="birthDate" l="Date de naissance (facultatif)" type="date" />
            </div>
          )}
          <legend className="sub">Adresse</legend>
          <div className="cf-grid">
            <T p={p} n="address1" l="Adresse" wide />
            <T p={p} n="address2" l="Complément" wide />
            <T p={p} n="address3" l="Complément (suite)" wide />
            <T p={p} n="zip" l="Code postal" />
            <T p={p} n="city" l="Ville" />
            <S p={p} n="country" l="Pays" opts={listes.pays} v={p.country ?? (c ? "" : listes.pays[0] ?? "")} />
            {listes.regions.length ? <S p={p} n="region" l="Région" opts={listes.regions} /> : <T p={p} n="region" l="Région" />}
          </div>
          <div className="cf-grid">
            <div className="field wide"><label htmlFor="f-notes">Commentaire</label><input id="f-notes" name="notes" defaultValue={c?.notes ?? ""} /></div>
            <div className="field"><label htmlFor="f-email">E-mail</label><input id="f-email" name="email" type="email" defaultValue={c?.email ?? ""} /></div>
            <T p={p} n="website" l="Site internet" />
            <div className="field">
              <label htmlFor="f-etab">Établissement</label>
              <select id="f-etab" name="etablissement" defaultValue={p.etablissement ?? etablissements[0]?.code ?? ""}>
                {etablissements.map((e) => <option key={e.code} value={e.code}>{e.code} · {e.name}</option>)}
              </select>
            </div>
            {pro && <T p={p} n="edi" l="Code client EDI" />}
          </div>
        </fieldset>

        <fieldset>
          <legend>Communication</legend>
          <div className="cf-grid">
            <div className="field"><label htmlFor="f-phone">Téléphone</label><input id="f-phone" name="phone" type="tel" defaultValue={c?.phone ?? ""} /></div>
            <T p={p} n="mobile" l="Mobile" type="tel" />
            {pro && <T p={p} n="fax" l="Fax" type="tel" />}
            <S p={p} n="nationality" l="Nationalité" opts={listes.nationalites} />
            <S p={p} n="language" l="Langue" opts={listes.langues} />
            <S p={p} n="salesRep" l="Commercial" opts={commerciaux} />
            <S p={p} n="zone" l="Zone" opts={listes.zones} />
          </div>
          <legend className="sub">Classification</legend>
          <div className="cf-grid">
            <S p={p} n="origin" l="Origine" opts={listes.origines} />
            <S p={p} n="sector" l="Secteur d'activité" opts={listes.secteurs} />
          </div>
          {pro && (
            <>
              <legend className="sub">Identifiants</legend>
              <div className="cf-grid">
                <T p={p} n="siret" l="Code SIRET" />
                <T p={p} n="nif" l="Code NIF (n° de TVA intracommunautaire)" />
              </div>
            </>
          )}
        </fieldset>
      </div>

      <div hidden={tab !== "infos"}>
        <div className="cf-grid">
          <div className="field">
            <label htmlFor="f-status">Statut</label>
            <select id="f-status" name="status" defaultValue={c?.status ?? "client"}><option value="client">Client</option><option value="prospect">Prospect</option></select>
          </div>
          <div className="field"><label htmlFor="f-card">N° carte fidélité</label><input id="f-card" name="loyaltyCard" defaultValue={c?.loyaltyCard ?? ""} /></div>
        </div>
        <CustomFieldInputs fields={customFields} values={c?.attributes ?? {}} />
        {!customFields.length && <p className="muted">Aucun champ propre à ton métier. Ils se règlent dans Paramètres.</p>}
      </div>

      <div className="cf-foot">
        <label className="chk"><input type="checkbox" name="closed" defaultChecked={c?.closed} /><span>Fermé<small>N&apos;est plus proposé en caisse</small></span></label>
        <label className="chk">
          <input type="checkbox" name="marketingConsent" defaultChecked={c?.marketingConsent} />
          <span>Publipostage<small>{c?.consentAt ? `Accord du client donné le ${c.consentAt}` : "Le client accepte de recevoir des offres (e-mail, SMS, courrier)"}</small></span>
        </label>
        <div className="field" style={{ margin: 0 }}><label htmlFor="f-open">Date d&apos;ouverture</label><input id="f-open" name="openedOn" type="date" defaultValue={p.openedOn ?? new Date().toISOString().slice(0, 10)} /></div>
        <div className="cf-encours"><small className="muted">Encours</small><b>0,00 €</b><small className="muted">comptes clients à venir</small></div>
      </div>
      {c && (
        <p className="audit">Créé le {c.createdAt}{c.createdBy ? ` par ${c.createdBy}` : ""}{c.updatedAt ? ` · Modifié le ${c.updatedAt}${c.updatedBy ? ` par ${c.updatedBy}` : ""}` : ""}</p>
      )}
      </div>

      {formErr && <p className="err-box" role="alert">⚠ {formErr}</p>}
      <div className="row" style={{ marginTop: ".6rem" }}><button className="btn btn-primary">Enregistrer</button></div>
    </form>
  );
}
