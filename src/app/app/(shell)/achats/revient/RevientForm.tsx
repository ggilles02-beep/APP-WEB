"use client";

import { useState } from "react";
import { calculRevient, METHODES, type FraisRevient, type LigneRevient, type Methode } from "@/lib/revient";
import { useHauteurDispo } from "@/components/useHauteur";

const f2 = (c: number) => (c / 100).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const lire = (v: string) => { const x = Number(v.replace(",", ".").replace(/\s/g, "")); return Number.isFinite(x) ? Math.round(x * 100) : 0; };
type FraisSaisi = { label: string; montant: string; methode: Methode };

/** Saisie des frais d'une réception et calcul en direct du prix de revient par ligne. */
export function RevientForm({ lignes: lignes0, fraisInit, remisePct, eco, saisie = false }: { lignes: LigneRevient[]; fraisInit: FraisRevient[]; remisePct: number; eco: boolean; saisie?: boolean }) {
  const zone = useHauteurDispo<HTMLDivElement>(60, 140);
  const [frais, setFrais] = useState<FraisSaisi[]>(() => [...fraisInit.map((f) => ({ label: f.label, montant: f.cents ? f2(f.cents).replace(/\s/g, "") : "", methode: f.methode })), { label: "", montant: "", methode: "valeur" as Methode }]);
  const [manuel, setManuel] = useState<Record<string, string>>({});
  // Calcul sur une sélection d'articles (GYL 10 déc.) : quantité et prix d'achat modifiables à la ligne.
  const [qtes, setQtes] = useState<Record<string, string>>(() => Object.fromEntries(lignes0.map((l) => [l.cle, String(l.qty).replace(".", ",")])));
  const [pas, setPas] = useState<Record<string, string>>(() => Object.fromEntries(lignes0.map((l) => [l.cle, f2(l.paCents).replace(/\s/g, "")])));
  const lignes = saisie ? lignes0.map((l) => ({ ...l, qty: Math.max(0, Number((qtes[l.cle] ?? "").replace(",", ".")) || 0), paCents: lire(pas[l.cle] ?? "") })) : lignes0;
  const fr: FraisRevient[] = frais.filter((f) => f.label.trim() || lire(f.montant)).map((f) => ({ label: f.label.trim() || "Frais", cents: lire(f.montant), methode: f.methode }));
  const avecManuel = fr.some((f) => f.methode === "manuel");
  const r = calculRevient(lignes.map((l) => ({ ...l, manuelCents: avecManuel ? lire(manuel[l.cle] ?? "") : 0 })), fr, { remisePct, eco });
  const set = (i: number, p: Partial<FraisSaisi>) => setFrais((x) => {
    const n = x.map((f, j) => (j === i ? { ...f, ...p } : f));
    return n[n.length - 1].label || n[n.length - 1].montant ? [...n, { label: "", montant: "", methode: "valeur" }] : n;
  });
  const totalPa = r.lignes.reduce((a, l) => a + l.paNetCents * l.qty, 0);
  return (
    <>
      <div className="rv-haut">
        <table className="list rv-frais">
          <thead><tr><th>Frais</th><th className="num">Montant HT</th><th>Répartition</th></tr></thead>
          <tbody>
            {frais.map((f, i) => (
              <tr key={i}>
                <td><input name="frais_label" value={f.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Autre frais…" aria-label="Type de frais" /></td>
                <td className="num"><input name="frais_montant" inputMode="decimal" value={f.montant} onChange={(e) => set(i, { montant: e.target.value })} aria-label={`Montant ${f.label}`} style={{ width: "7rem", textAlign: "right" }} /></td>
                <td><select name="frais_methode" value={f.methode} onChange={(e) => set(i, { methode: e.target.value as Methode })} aria-label={`Répartition ${f.label}`}>{Object.entries(METHODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="rv-synthese">
          <div><span>Achats HT{remisePct ? ` (remise ${remisePct} % déduite)` : ""}</span><b>{f2(totalPa)}</b></div>
          <div><span>Total des frais</span><b>{f2(r.totalFrais)}</b></div>
          {eco && <div><span>Éco-participation</span><b>{f2(r.lignes.reduce((a, l) => a + l.ecoCents * l.qty, 0))}</b></div>}
          <div><span>Coût de revient total</span><b>{f2(r.lignes.reduce((a, l) => a + l.revientTotalCents, 0))}</b></div>
          <div><span>Coefficient de frais</span><b>{totalPa ? (1 + r.totalFrais / totalPa).toLocaleString("fr-FR", { maximumFractionDigits: 4 }) : "—"}</b></div>
          {r.nonReparti !== 0 && <p className="error" style={{ margin: ".3rem 0 0" }}>{f2(r.nonReparti)} non réparti(s) : vérifie les poids des articles ou les montants saisis à la main.</p>}
        </div>
      </div>
      <div className="grille-scroll" ref={zone}>
        <table className="list grille-saisie">
          <thead><tr><th>Code</th><th>Article</th><th className="num">Qté</th><th className="num">{saisie ? "PA HT" : "PA HT net"}</th>{lignes.some((l) => l.poids) && <th className="num">Poids</th>}{avecManuel && <th className="num">Frais à la main</th>}<th className="num">Frais répartis</th>{eco && <th className="num">Éco unit.</th>}<th className="num">Revient unitaire</th><th className="num">Revient total</th></tr></thead>
          <tbody>
            {lignes.map((l, i) => {
              const c = r.lignes[i];
              return (
                <tr key={l.cle}>
                  <td>{l.sku ?? ""}</td><td>{l.name}</td>{saisie ? (
                    <>
                      <td className="num"><input name={`qty_${l.cle}`} inputMode="decimal" value={qtes[l.cle] ?? ""} onChange={(e) => setQtes((x) => ({ ...x, [l.cle]: e.target.value }))} style={{ width: "5rem", textAlign: "right" }} aria-label={`Quantité ${l.name}`} /></td>
                      <td className="num"><input name={`pa_${l.cle}`} inputMode="decimal" value={pas[l.cle] ?? ""} onChange={(e) => setPas((x) => ({ ...x, [l.cle]: e.target.value }))} style={{ width: "6rem", textAlign: "right" }} aria-label={`Prix d'achat ${l.name}`} /></td>
                    </>
                  ) : <><td className="num">{l.qty.toLocaleString("fr-FR")}</td><td className="num">{f2(c.paNetCents)}</td></>}
                  {lignes.some((x) => x.poids) && <td className="num muted">{l.poids ? `${l.poids.toLocaleString("fr-FR")} kg` : "—"}</td>}
                  {avecManuel && <td className="num"><input name={`manuel_${l.cle}`} inputMode="decimal" value={manuel[l.cle] ?? ""} onChange={(e) => setManuel((x) => ({ ...x, [l.cle]: e.target.value }))} style={{ width: "6rem", textAlign: "right" }} aria-label={`Frais à la main ${l.name}`} /></td>}
                  <td className="num">{f2(c.fraisCents)}</td>
                  {eco && <td className="num">{c.ecoCents ? f2(c.ecoCents) : ""}</td>}
                  <td className="num"><b>{f2(c.revientUnitCents)}</b></td><td className="num">{f2(c.revientTotalCents)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
