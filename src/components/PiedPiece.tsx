"use client";

import { useState } from "react";
import Link from "next/link";
import { Printer, Save, Check, X } from "lucide-react";
import { calculPied, type Pied } from "@/lib/pied";

export type PiedOptions = {
  remise?: boolean; port?: boolean; acompte?: boolean; tva?: boolean;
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
export function PiedPiece({ bases, opts, readOnly = false }: { bases: [number, number][]; opts: PiedOptions; readOnly?: boolean }) {
  const ini = opts.initial ?? {};
  const [remise, setRemise] = useState(ini.remisePct ? String(ini.remisePct).replace(".", ",") : "");
  const [soit, setSoit] = useState<string | null>(null); // montant saisi à la place du %
  const [port, setPort] = useState(ini.portCents ? f2(ini.portCents).replace(/\s/g, "") : "");
  const tauxListe = opts.tauxTva?.length ? opts.tauxTva : [2000, 1000, 550, 210, 0];
  const [portTva, setPortTva] = useState(String(ini.portTva ?? tauxListe[0]));
  const [acompte, setAcompte] = useState(ini.acompteCents ? f2(ini.acompteCents).replace(/\s/g, "") : "");
  const [vueTva, setVueTva] = useState(false);

  const brut = bases.reduce((a, [, b]) => a + b, 0);
  const pct = soit != null ? (brut ? Math.min(100, (lire(soit) * 100 * 100) / brut) : 0) : lire(remise);
  const c = calculPied(bases, {
    remisePct: opts.remise ? pct : 0,
    portCents: opts.port ? Math.round(lire(port) * 100) : 0, portTva: Number(portTva) || 0,
    acompteCents: opts.acompte ? Math.round(lire(acompte) * 100) : 0,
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
          {opts.port && (
            <>
              <label htmlFor="pp-port">Port HT</label>
              <span className="pp-pair">
                <input id="pp-port" name="pied_port" inputMode="decimal" value={port} readOnly={readOnly} onChange={(e) => setPort(e.target.value)} />
                <select name="pied_port_tva" aria-label="TVA du port" value={portTva} disabled={readOnly} onChange={(e) => setPortTva(e.target.value)}>
                  {tauxListe.map((t) => <option key={t} value={t}>TVA {taux(t)}</option>)}
                </select>
              </span>
            </>
          )}
        </div>
        {(opts.remise || opts.port || opts.tva !== false) && <div className="pp-col">
          {(opts.remise || opts.port) && <><label>Total HT net</label>{ro(c.htNet)}</>}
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
