"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer, Save, Check, X } from "lucide-react";
import { calculPied, CLES_FRAIS, type CleFrais, type Pied } from "@/lib/pied";
import type { TaxesNature } from "@/lib/taxes-pieces";

export type PiedOptions = {
  remise?: boolean; port?: boolean; acompte?: boolean; tva?: boolean;
  /** Zones de frais réglées par nature (Paramètres › Documents) ; sans elles, seul le port (option port). */
  zones?: TaxesNature;
  imprimer?: string; fermer?: string; enregistrer?: string | false; valider?: boolean;
  tauxTva?: number[]; initial?: Pied;
};

const f2 = (c: number) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lire = (v: string) => { const x = Number(v.replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? x : 0; };
const taux = (t: number) => `${(t / 100).toLocaleString("fr-FR")} %`;

/**
 * Pied de la grille de saisie (GYL, 9 déc. : modèle « pied de la grille de saisie ») : une bande compacte sous la grille,
 * totaux à gauche et au centre, acompte et net à payer à droite ; en dessous, TVA et Complément à gauche,
 * Imprimer, Enregistrer, Valider et Fermer à droite. Les montants calculés sont en lecture seule.
 */
const LIB: Record<CleFrais, string> = { frais: "Frais autres", taxes: "Taxes", eco: "Éco-part." };

export function PiedPiece({ bases, opts, readOnly = false, ecoLignes = 0 }: { bases: [number, number][]; opts: PiedOptions; readOnly?: boolean; ecoLignes?: number }) {
  const ini = opts.initial ?? {};
  const z = opts.zones;
  const portOn = z ? z.port.actif : !!opts.port;
  const portPct = z?.port.mode === "pourcent";
  const fraisOn = (k: CleFrais) => !!z?.[k].actif;
  const ecoAuto = fraisOn("eco") && !!z?.eco.ligne && ecoLignes > 0;
  const [fr, setFr] = useState<Record<CleFrais, string>>(() => Object.fromEntries(CLES_FRAIS.map((k) => {
    const f = ini.frais?.[k];
    return [k, f?.pct ? String(f.pct).replace(".", ",") : f?.montantCents ? f2(f.montantCents).replace(/\s/g, "") : ""];
  })) as Record<CleFrais, string>);
  const [remise, setRemise] = useState(ini.remisePct ? String(ini.remisePct).replace(".", ",") : "");
  const [soit, setSoit] = useState<string | null>(null); // montant saisi à la place du %
  const [port, setPort] = useState(ini.portPct ? String(ini.portPct).replace(".", ",") : ini.portCents ? f2(ini.portCents).replace(/\s/g, "") : "");
  const tauxListe = opts.tauxTva?.length ? opts.tauxTva : [2000, 1000, 550, 210, 0];
  const [portTva, setPortTva] = useState(String(ini.portTva ?? z?.port.tva ?? tauxListe[0]));
  const [acompte, setAcompte] = useState(ini.acompteCents ? f2(ini.acompteCents).replace(/\s/g, "") : "");
  const [vueTva, setVueTva] = useState(false);

  const brut = bases.reduce((a, [, b]) => a + b, 0);
  const pct = soit != null ? (brut ? Math.min(100, (lire(soit) * 100 * 100) / brut) : 0) : lire(remise);
  const frais: Pied["frais"] = {};
  for (const k of CLES_FRAIS) {
    if (!fraisOn(k)) continue;
    const tva = z![k].tva;
    if (k === "eco" && ecoAuto) frais[k] = { montantCents: ecoLignes, tva };
    else if (z![k].mode === "pourcent") frais[k] = { pct: lire(fr[k]), tva };
    else frais[k] = { montantCents: Math.round(lire(fr[k]) * 100), tva };
  }
  const c = calculPied(bases, {
    remisePct: opts.remise ? pct : 0,
    ...(portOn ? (portPct ? { portPct: lire(port) } : { portCents: Math.round(lire(port) * 100) }) : {}), portTva: Number(portTva) || 0,
    acompteCents: opts.acompte ? Math.round(lire(acompte) * 100) : 0,
    frais,
  });
  const ro = (v: number) => <input className="pp-ro" value={f2(v)} readOnly tabIndex={-1} />;
  const complement = (e: React.MouseEvent) => (e.currentTarget as HTMLElement).closest("form")?.classList.toggle("sans-compl");

  return (
    <div className="pied-piece">
      <input type="hidden" name="pied_remise" value={opts.remise ? String(Math.round(pct * 100) / 100) : ""} />
      <div className="pp-zones">
        <div className="pp-col">
          <label>Total HT</label>{ro(c.brut)}
          {opts.remise && (
            <>
              <label htmlFor="pp-remise">% Remise</label>
              <span className="pp-pair">
                <input id="pp-remise" inputMode="decimal" value={soit != null ? String(Math.round(pct * 100) / 100).replace(".", ",") : remise} readOnly={readOnly}
                  onChange={(e) => { setSoit(null); setRemise(e.target.value); }} />
                <span>% soit</span>
                <input aria-label="Remise en euros" inputMode="decimal" value={soit ?? (c.remiseCents ? f2(c.remiseCents).replace(/\s/g, "") : "")} readOnly={readOnly}
                  onChange={(e) => setSoit(e.target.value)} onBlur={() => { if (soit != null) { setRemise(String(Math.round(pct * 100) / 100).replace(".", ",")); setSoit(null); } }} />
              </span>
            </>
          )}
          {portOn && (
            <>
              <label htmlFor="pp-port">{portPct ? "Port %" : "Port HT"}</label>
              <span className="pp-pair">
                <input id="pp-port" name="pied_port" inputMode="decimal" value={port} readOnly={readOnly} onChange={(e) => setPort(e.target.value)} />
                {portPct && <input type="hidden" name="pied_port_mode" value="pourcent" />}
                <select name="pied_port_tva" aria-label="TVA du port" value={portTva} disabled={readOnly} onChange={(e) => setPortTva(e.target.value)}>
                  {tauxListe.map((t) => <option key={t} value={t}>TVA {taux(t)}</option>)}
                </select>
              </span>
            </>
          )}
        </div>
        {CLES_FRAIS.some(fraisOn) && (
          <div className="pp-col">
            {CLES_FRAIS.filter(fraisOn).map((k) => {
              const conf = z![k];
              const auto = k === "eco" && ecoAuto;
              return (
                <span key={k} style={{ display: "contents" }}>
                  <label htmlFor={`pp-${k}`} title={conf.tva < 0 ? "Non soumis à TVA" : `TVA ${taux(conf.tva)}`}>{LIB[k]}{conf.mode === "pourcent" && !auto ? " %" : ""}</label>
                  <span className="pp-pair">
                    <input id={`pp-${k}`} name={`pied_${k}`} inputMode="decimal" className={auto ? "pp-ro" : undefined}
                      value={auto ? f2(ecoLignes).replace(/\s/g, "") : fr[k]} readOnly={readOnly || auto} tabIndex={auto ? -1 : undefined}
                      title={auto ? "Cumul de l'éco-participation saisie à la ligne" : undefined}
                      onChange={(e) => setFr((x) => ({ ...x, [k]: e.target.value }))} />
                    {conf.mode === "pourcent" && !auto && <><input type="hidden" name={`pied_${k}_mode`} value="pourcent" /><span>soit {f2(c.frais[k])}</span></>}
                    <input type="hidden" name={`pied_${k}_tva`} value={conf.tva} />
                  </span>
                </span>
              );
            })}
          </div>
        )}
        {(opts.remise || portOn || opts.tva !== false) && <div className="pp-col">
          {(opts.remise || portOn || CLES_FRAIS.some(fraisOn)) && <><label>Total HT net</label>{ro(c.htNet)}</>}
          {opts.tva !== false && <><label>Total TVA</label>{ro(c.tva)}<label><b>Total TTC</b></label>{ro(c.ttc)}</>}
        </div>}
        {opts.acompte && (
          <div className="pp-col">
            <label htmlFor="pp-acompte">Acompte</label>
            <input id="pp-acompte" name="pied_acompte" inputMode="decimal" value={acompte} readOnly={readOnly} onChange={(e) => setAcompte(e.target.value)} />
            <label><b>Net à payer</b></label>{ro(c.net)}
          </div>
        )}
        {vueTva && opts.tva !== false && (
          <table className="pp-tva">
            <thead><tr><th>Taux</th><th>Base HT</th><th>TVA</th></tr></thead>
            <tbody>{c.parTaux.length ? c.parTaux.map((t) => <tr key={t.taux}><td>{taux(t.taux)}</td><td>{f2(t.base)}</td><td>{f2(t.tva)}</td></tr>) : <tr><td colSpan={3}>—</td></tr>}</tbody>
          </table>
        )}
      </div>
      <div className="pp-boutons">
        {opts.tva !== false && <button type="button" className="pp-btn" onClick={() => setVueTva((v) => !v)} aria-pressed={vueTva}>TVA</button>}
        <button type="button" className="pp-btn" onClick={complement} title="Afficher ou masquer les champs complémentaires de l'en-tête">Complément</button>
        <span className="spacer" />
        {opts.imprimer && <a className="pp-btn" href={opts.imprimer} target="_blank" rel="noreferrer"><Printer size={14} /> Imprimer</a>}
        {!readOnly && opts.enregistrer !== false && <button className="pp-btn pp-principal" name="apres" value="rester"><Save size={14} /> {opts.enregistrer || "Enregistrer"}</button>}
        {!readOnly && opts.valider && <button className="pp-btn" name="apres" value="fermer"><Check size={14} /> Valider</button>}
        {opts.fermer && <Link className="pp-btn" href={opts.fermer}><X size={14} /> Fermer</Link>}
      </div>
    </div>
  );
}
