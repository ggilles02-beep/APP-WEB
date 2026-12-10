"use client";

import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { useEffect, useMemo, useRef, useState } from "react";
import { euros } from "@/lib/money";
import { ean13Valide } from "@/lib/barcode";
import { MODELES_DEFAUT, cssModele, documentImpression, htmlEtiquette, htmlPlanches, lireModele, marges, type ModeleEtq } from "@/lib/etiquettes-modeles";
import { marquerImprimes } from "./actions";

export type EtqRow = {
  id: string; sku: string; name: string; dims: string; code: string; priceCents: number; poids: boolean;
  stock: number | null; famille: string; fournisseur: string; marque: string; active: boolean;
  promoCents?: number | null; dlc?: string | null; contenance?: number | null;
};

const s = (n: number) => (n > 1 ? "s" : "");
const CLE = "etiquettes_modele"; // choix de l'utilisateur : modèle et 1re étiquette
/** Anciens réglages (format seul) → modèle proposé le plus proche. */
const ANCIENS: Record<string, string> = { "a4-3x8": "std-codebarre", "a4-4x10": "std-prix", "a4-2x7": "std-rayon", "rl-50x30": "std-rouleau", "rl-40x25": "std-textile" };
export type LotRow = { reception: number; date: string; fournisseur: string; lignes: { id: string; qte: number }[] };

export function EtiquettesForm({ rows, commerce, modelesEntreprise, lots, reception, gerant }: { rows: EtqRow[]; commerce: string; modelesEntreprise: unknown; lots: LotRow[]; reception?: number; gerant: boolean }) {
  // ---- 1. Choix des articles ----
  const [mode, setMode] = useState<"demande" | "famille" | "fournisseur">("demande");
  const [q, setQ] = useState("");
  const [famille, setFamille] = useState("");
  const [fourn, setFourn] = useState("");
  const [inactifs, setInactifs] = useState(false);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const lotInit = reception ? lots.find((l) => l.reception === reception) : undefined;
  const [liste, setListe] = useState<{ id: string; qte: number }[]>(() => (lotInit ? lotInit.lignes.filter((x) => byId.has(x.id)) : []));
  const [lotsCharges, setLotsCharges] = useState<number[]>(lotInit ? [lotInit.reception] : []);
  const [lotsImprimes, setLotsImprimes] = useState<number[]>([]);
  const chargerLot = (l: LotRow) => {
    const m = new Map(liste.map((x) => [x.id, x.qte]));
    for (const x of l.lignes) if (byId.has(x.id)) m.set(x.id, (m.get(x.id) ?? 0) + x.qte);
    setListe([...m].map(([id, qte]) => ({ id, qte })));
    setLotsCharges([...new Set([...lotsCharges, l.reception])]);
  };
  const base = rows.filter((r) => inactifs || r.active);
  const familles = useMemo(() => [...new Set(rows.map((r) => r.famille).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const fournisseurs = useMemo(() => [...new Set(rows.map((r) => r.fournisseur).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const candidats =
    mode === "famille" ? (famille ? base.filter((r) => r.famille === famille) : [])
    : mode === "fournisseur" ? (fourn ? base.filter((r) => r.fournisseur === fourn) : [])
    : q.trim().length >= 1 ? base.filter((r) => `${r.sku} ${r.name} ${r.code}`.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 50) : [];

  // ---- 2. Quantités ----
  const [qteDef, setQteDef] = useState("1");
  const [selonStock, setSelonStock] = useState(false);
  const qteDe = (r: EtqRow) => (selonStock ? Math.max(0, Math.round(r.stock ?? 0)) : Math.max(0, Math.round(Number(qteDef) || 0)));
  const ajouter = (rs: EtqRow[]) => {
    const deja = new Set(liste.map((x) => x.id));
    setListe([...liste, ...rs.filter((r) => !deja.has(r.id)).map((r) => ({ id: r.id, qte: qteDe(r) }))]);
  };
  const appliquerQte = () => setListe(liste.map((x) => ({ ...x, qte: qteDe(byId.get(x.id)!) })));
  const setQte = (id: string, v: string) => setListe(liste.map((x) => (x.id === id ? { ...x, qte: Math.max(0, Math.min(999, Math.round(Number(v) || 0))) } : x)));
  const retirer = (id: string) => setListe(liste.filter((x) => x.id !== id));

  // ---- 3. Modèle ----
  const [persos] = useState<ModeleEtq[]>(() => (Array.isArray(modelesEntreprise) ? modelesEntreprise.map(lireModele).filter((m): m is ModeleEtq => !!m) : []));
  const tous = [...MODELES_DEFAUT, ...persos];
  const [choix, setChoix] = useState<{ modele: string; debut: number }>({ modele: "std-codebarre", debut: 1 });
  const [travail, setTravail] = useState<ModeleEtq>(MODELES_DEFAUT[0]);
  const choisir = (id: string, debut = choix.debut) => {
    const x = tous.find((y) => y.id === id) ?? MODELES_DEFAUT[0];
    setTravail(x);
    const c = { modele: x.id, debut };
    setChoix(c); ecrirePreference(CLE, c).catch(() => {});
  };
  useEffect(() => {
    lirePreference(CLE).then((v) => {
      const o = (v ?? {}) as { modele?: string; format?: string; debut?: number };
      const id = o.modele ?? (o.format ? ANCIENS[o.format] : undefined) ?? "std-codebarre";
      const x = tous.find((y) => y.id === id) ?? MODELES_DEFAUT[0];
      setTravail(x); setChoix({ modele: x.id, debut: Math.max(1, Number(o.debut) || 1) });
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const m = travail;
  const f = m.format;
  const g = marges(f);

  // ---- 4. Aperçu ----
  const etiquettes = liste.flatMap((x) => Array.from({ length: x.qte }, () => byId.get(x.id)!)).filter(Boolean);
  const total = etiquettes.length;
  const debut = Math.max(1, Math.min(f.planche ? f.cols * f.rows : 1, choix.debut || 1));
  const vides = f.planche ? debut - 1 : 0;
  const parPage = f.planche ? f.cols * f.rows : 1;
  const nbPages = Math.ceil((total + vides) / parPage);
  const sansCode = liste.filter((x) => { const r = byId.get(x.id)!; return m.contenu.barre && !ean13Valide(r.code); }).length;
  // Exemple pour l'aperçu quand la liste est vide.
  const exemple: EtqRow = { id: "x", sku: "AR0001", name: "Article exemple", dims: "M / Bleu", code: "3760123456784", priceCents: 1990, poids: false, stock: null, famille: "Famille", fournisseur: "Fournisseur", marque: "Marque", active: true, promoCents: 1490, dlc: new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10), contenance: 0.5 };
  const donnees = total ? etiquettes.slice(0, parPage - vides > 0 ? parPage - vides : 1) : Array.from({ length: Math.min(parPage, f.planche ? parPage : 3) }, () => exemple);
  const pagesApercu = htmlPlanches(m, donnees.map((r) => htmlEtiquette(m, r, commerce)), debut);

  const apercuRef = useRef<HTMLDivElement>(null);
  const imprimer = () => {
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) return;
    w.document.write(documentImpression(m, htmlPlanches(m, etiquettes.map((r) => htmlEtiquette(m, r, commerce)), debut)));
    w.document.close();
    if (lotsCharges.length) { marquerImprimes(lotsCharges).catch(() => {}); setLotsImprimes([...lotsImprimes, ...lotsCharges]); setLotsCharges([]); }
  };
  const lotsVisibles = lots.filter((l) => !lotsImprimes.includes(l.reception));

  return (
    <div className="se-page">
      {lotsVisibles.length > 0 && (
        <section className="card etq-lots">
          <h2 className="se-h">Étiquettes des réceptions <span className="badge">{lotsVisibles.length}</span></h2>
          <div className="se-scroll">
            <table className="list se-table">
              <thead><tr><th>Réception</th><th>Date</th><th>Fournisseur</th><th className="num">Articles</th><th className="num">Étiquettes</th><th /></tr></thead>
              <tbody>
                {lotsVisibles.map((l) => (
                  <tr key={l.reception}>
                    <td>R{String(l.reception).padStart(5, "0")}</td><td>{new Date(l.date).toLocaleDateString("fr-FR")}</td><td>{l.fournisseur}</td>
                    <td className="num">{l.lignes.length}</td><td className="num">{l.lignes.reduce((t, x) => t + x.qte, 0)}</td>
                    <td className="num">{lotsCharges.includes(l.reception) ? <span className="muted">dans la liste</span> : <button type="button" className="btn" onClick={() => chargerLot(l)}>Ajouter à la liste</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="card">
        <h2 className="se-h">1. Articles</h2>
        <div className="cf-kind etq-mode">
          {([["demande", "À la demande"], ["famille", "Par famille"], ["fournisseur", "Par fournisseur"]] as const).map(([k, l]) => (
            <label key={k} className={mode === k ? "on" : ""}><input type="radio" name="etq-mode" checked={mode === k} onChange={() => setMode(k)} />{l}</label>
          ))}
        </div>
        <div className="se-filtres">
          {mode === "demande" && <input type="search" placeholder="Code, libellé ou code-barres" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Rechercher un article" autoFocus />}
          {mode === "famille" && (
            <select value={famille} onChange={(e) => setFamille(e.target.value)} aria-label="Famille">
              <option value="">Choisir une famille…</option>
              {familles.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          {mode === "fournisseur" && (
            <select value={fourn} onChange={(e) => setFourn(e.target.value)} aria-label="Fournisseur">
              <option value="">Choisir un fournisseur…</option>
              {fournisseurs.map((f) => <option key={f} value={f}>{f}</option>)}
            </select>
          )}
          <label className="chk se-chk"><input type="checkbox" checked={inactifs} onChange={(e) => setInactifs(e.target.checked)} /><span>Inclure les inactifs</span></label>
          {candidats.length > 0 && (
            <button type="button" className="btn btn-primary" onClick={() => ajouter(candidats)}>
              Ajouter {mode === "demande" ? "tous les résultats" : `les ${candidats.length} article${s(candidats.length)}`}
            </button>
          )}
        </div>
        {candidats.length > 0 && (
          <div className="se-scroll etq-cand">
            <table className="list se-table">
              <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th>Famille</th><th>Fournisseur</th><th className="num">Prix</th><th className="num">Stock</th><th /></tr></thead>
              <tbody>
                {candidats.map((r) => (
                  <tr key={r.id} onClick={() => ajouter([r])}>
                    <td>{r.sku}</td><td>{r.name}</td><td>{r.code || <span className="muted">—</span>}</td><td>{r.famille}</td><td>{r.fournisseur}</td>
                    <td className="num">{euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                    <td className="num">{liste.some((x) => x.id === r.id) ? <span className="muted">ajouté</span> : <button type="button" className="btn">+ Ajouter</button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {mode !== "demande" && ((mode === "famille" && famille) || (mode === "fournisseur" && fourn)) && !candidats.length && <p className="muted">Aucun article pour ce choix.</p>}
      </section>

      <section className="card">
        <h2 className="se-h">2. Étiquettes à imprimer <span className="badge">{total} étiquette{s(total)}</span></h2>
        <div className="se-actions">
          <span>Quantité par article :</span>
          <input className="etq-qte" inputMode="numeric" value={qteDef} onChange={(e) => setQteDef(e.target.value)} disabled={selonStock} aria-label="Quantité par article" />
          <label className="chk se-chk"><input type="checkbox" checked={selonStock} onChange={(e) => setSelonStock(e.target.checked)} /><span>Selon le stock</span></label>
          <button type="button" className="btn" onClick={appliquerQte} disabled={!liste.length}>Appliquer à toute la liste</button>
          {liste.length > 0 && <button type="button" className="btn" onClick={() => setListe([])}>Vider la liste</button>}
        </div>
        {liste.length ? (
          <div className="se-scroll">
            <table className="list se-table">
              <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th className="num">Prix</th><th className="num">Stock</th><th className="num">Étiquettes</th><th /></tr></thead>
              <tbody>
                {liste.map((x) => {
                  const r = byId.get(x.id)!;
                  return (
                    <tr key={x.id}>
                      <td>{r.sku}</td><td>{r.name}</td>
                      <td>{r.code ? r.code : <span className="err-txt">aucun</span>}{r.code && !ean13Valide(r.code) && <small className="muted"> (pas EAN 13)</small>}</td>
                      <td className="num">{euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                      <td className="num"><input className="etq-qte" inputMode="numeric" value={x.qte} onChange={(e) => setQte(x.id, e.target.value)} aria-label={`Étiquettes pour ${r.name}`} /></td>
                      <td className="num"><button type="button" className="btn" onClick={() => retirer(x.id)} aria-label={`Retirer ${r.name}`}>Retirer</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <p className="muted">Ajoute des articles à l&apos;étape 1.</p>}
        {sansCode > 0 && <p className="err-txt">{sansCode} article{s(sansCode)} sans code-barres EAN 13 : le code est imprimé en clair, sans barres.</p>}
      </section>

      <section className="card">
        <h2 className="se-h">3. Modèle et aperçu</h2>
        <div className="etq-modele">
          <select value={choix.modele} onChange={(e) => choisir(e.target.value)} aria-label="Modèle d'étiquette">
            <optgroup label="Modèles proposés">{MODELES_DEFAUT.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
            {persos.length > 0 && <optgroup label="Modèles de l'entreprise">{persos.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>}
          </select>
          {f.planche && (
            <label className="etq-debut">Commencer à l&apos;étiquette n°
              <input inputMode="numeric" value={choix.debut} onChange={(e) => { const c = { ...choix, debut: Math.max(1, Math.min(f.cols * f.rows, Number(e.target.value) || 1)) }; setChoix(c); ecrirePreference(CLE, c).catch(() => {}); }} aria-label="Première étiquette" />
            </label>
          )}
          <span className="muted">{f.planche ? `Planche A4 · ${f.cols} × ${f.rows} · ${f.w} × ${f.h} mm` : `Rouleau · ${f.w} × ${f.h} mm`}</span>
          {gerant && <a className="btn" href="/app/parametres/documents/etiquettes">Régler les modèles</a>}
        </div>
        <div className={`etq-apercu${f.planche ? " a4" : ""}`} ref={apercuRef}>
          <style>{cssModele(m, ".etq-apercu")}</style>
          {f.planche
            ? <div className="etq-feuille" style={{ padding: `${g.mh}mm 0 0 ${g.mg}mm` }} dangerouslySetInnerHTML={{ __html: pagesApercu[0] ?? "" }} />
            : <div className="etq-rouleau" dangerouslySetInnerHTML={{ __html: donnees.slice(0, 6).map((r) => htmlEtiquette(m, r, commerce)).join("") }} />}
        </div>
        {!total && <p className="muted">Aperçu avec un article exemple.</p>}
        {total > 0 && nbPages > 1 && <p className="muted">Aperçu de la 1re {f.planche ? "planche" : "étiquette"} ; {nbPages} {f.planche ? "planches" : "étiquettes"} seront imprimées.</p>}
        <div className="se-actions se-valider">
          <button type="button" className="btn btn-primary" disabled={!total} onClick={imprimer}>Imprimer {total} étiquette{s(total)}</button>
          {f.planche && total > 0 && <span className="muted">{nbPages} planche{s(nbPages)}</span>}
        </div>
      </section>
    </div>
  );
}
