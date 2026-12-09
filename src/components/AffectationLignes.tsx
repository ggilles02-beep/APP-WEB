"use client";

import { useState } from "react";
import { useHauteurDispo } from "@/components/useHauteur";

export type LigneAffectation = {
  cle: string;
  code?: string | null;
  designation: string;
  source: number; // quantité de la pièce d'origine
  deja: number; // déjà transformé (livré, reçu, facturé…)
  prixCents?: number | null; // prix unitaire HT
  caches?: Record<string, string>; // champs cachés envoyés avec la ligne
};

const fr = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 3 });
const num = (v: string) => { const n = Number(v.replace(/\s/g, "").replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : 0; };
const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

/**
 * Champs envoyés : « cle » (une par ligne), « <nomQte>_<cle> » et, si le prix est modifiable, « <nomPrix>_<cle> ».
 * Affectation des quantités d'une génération de pièce : rien n'est affecté d'office ; « Affecter toutes les quantités »
 * ou « Affecter » ligne par ligne reprend le reste à traiter. Le document n'est créé qu'au clic sur le bouton de validation.
 */
export function AffectationLignes({ lignes, nomQte, libelleSource = "Quantité", libelleDeja = "Déjà traité", libelleValider, prixModifiable = false, nomPrix = "prix", afficherPrix = true, depasser = false }: {
  lignes: LigneAffectation[]; nomQte: string; libelleSource?: string; libelleDeja?: string; libelleValider: string; prixModifiable?: boolean; nomPrix?: string; afficherPrix?: boolean; depasser?: boolean;
}) {
  const zone = useHauteurDispo<HTMLDivElement>(120);
  const reste = (l: LigneAffectation) => Math.max(0, Math.round((l.source - l.deja) * 1000) / 1000);
  const [qte, setQte] = useState<Record<string, string>>({});
  const [prix, setPrix] = useState<Record<string, string>>(() => Object.fromEntries(lignes.map((l) => [l.cle, l.prixCents == null ? "" : (l.prixCents / 100).toFixed(2).replace(".", ",")])));
  const toutAffecter = () => setQte(Object.fromEntries(lignes.map((l) => [l.cle, reste(l) ? fr(reste(l)).replace(/\s/g, "") : ""])));
  const affectees = lignes.filter((l) => num(qte[l.cle] ?? "") > 0);
  const trop = lignes.filter((l) => num(qte[l.cle] ?? "") > reste(l) + 1e-9);
  const pu = (l: LigneAffectation) => (prixModifiable ? Math.round(num(prix[l.cle] ?? "") * 100) : l.prixCents ?? 0);
  const total = affectees.reduce((s, l) => s + Math.round(num(qte[l.cle]) * pu(l)), 0);
  return (
    <div className="aff">
      <div className="row" style={{ gap: ".5rem", marginBottom: ".5rem", flexWrap: "wrap" }}>
        <button type="button" className="btn btn-primary" onClick={toutAffecter}>Affecter toutes les quantités</button>
        <button type="button" className="btn" onClick={() => setQte({})}>Tout effacer</button>
        <span className="muted" style={{ alignSelf: "center" }}>{affectees.length} ligne(s) affectée(s) sur {lignes.length}{afficherPrix ? ` · ${eur(total)} HT` : ""}</span>
      </div>
      <div className="grille-scroll" ref={zone}>
        <table className="list grille-saisie">
          <thead><tr><th>Code</th><th>Article</th><th className="num">{libelleSource}</th><th className="num">{libelleDeja}</th><th className="num">Reste</th><th className="num">À affecter</th><th />{afficherPrix && <><th className="num">PU HT</th><th className="num">Montant HT</th></>}</tr></thead>
          <tbody>
            {lignes.map((l) => {
              const r = reste(l), q = num(qte[l.cle] ?? "");
              return (
                <tr key={l.cle} className={q > r + 1e-9 && !depasser ? "imp-err" : q > 0 ? "aff-on" : undefined}>
                  <td>{l.code ?? ""}<input type="hidden" name="cle" value={l.cle} />{Object.entries(l.caches ?? {}).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}</td>
                  <td>{l.designation}</td>
                  <td className="num">{fr(l.source)}</td>
                  <td className="num muted">{l.deja ? fr(l.deja) : ""}</td>
                  <td className="num"><b>{fr(r)}</b></td>
                  <td className="num"><input name={`${nomQte}_${l.cle}`} inputMode="decimal" value={qte[l.cle] ?? ""} onChange={(e) => setQte((x) => ({ ...x, [l.cle]: e.target.value }))} readOnly={!r && !depasser} aria-label={`Quantité à affecter ${l.designation}`} style={{ width: 80, textAlign: "right" }} /></td>
                  <td>{r > 0 && <button type="button" className="btn btn-sm" onClick={() => setQte((x) => ({ ...x, [l.cle]: fr(r).replace(/\s/g, "") }))} title="Affecter le reste de cette ligne">Affecter</button>}</td>
                  {afficherPrix && (
                    <>
                      <td className="num">{prixModifiable ? <input name={`${nomPrix}_${l.cle}`} inputMode="decimal" value={prix[l.cle] ?? ""} onChange={(e) => setPrix((x) => ({ ...x, [l.cle]: e.target.value }))} aria-label={`Prix ${l.designation}`} style={{ width: 90, textAlign: "right" }} /> : eur(l.prixCents ?? 0)}</td>
                      <td className="num">{q ? eur(Math.round(q * pu(l))) : ""}</td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {trop.length > 0 && (depasser
        ? <p className="muted" style={{ color: "#b45309" }}>⚠ Quantité supérieure au reste (écart accepté) sur : {trop.map((l) => l.designation).join(", ")}.</p>
        : <p className="error">Quantité supérieure au reste sur : {trop.map((l) => l.designation).join(", ")}.</p>)}
      <button className="btn btn-primary" style={{ marginTop: ".6rem" }} disabled={!affectees.length || (trop.length > 0 && !depasser)}>{libelleValider}</button>
      {!affectees.length && <span className="muted" style={{ marginLeft: ".6rem" }}>Affecte au moins une quantité pour valider.</span>}
    </div>
  );
}
