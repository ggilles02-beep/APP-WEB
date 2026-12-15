"use client";

import { GrilleEtiquettes } from "./GrilleEtiquettes";
import type { DimInfo, DimOpts } from "@/lib/dimcrit";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";
import { useEffect, useMemo, useRef, useState } from "react";
import { euros } from "@/lib/money";
import { ean13Valide } from "@/lib/barcode";
import { MODELES_DEFAUT, cssModele, documentImpression, htmlEtiquette, htmlPlanches, lireModele, marges, type ModeleEtq } from "@/lib/etiquettes-modeles";
import { lignesPiece, marquerImprimes, type TypePieceEtq } from "./actions";

export type EtqRow = {
  id: string; sku: string; name: string; dims: string; code: string; priceCents: number; poids: boolean;
  stock: number | null; famille: string; fournisseur: string; marque: string; active: boolean;
  promoCents?: number | null; dlc?: string | null; contenance?: number | null;
  /** Autres codes (référencement) et dimensions : recherche et ajout par dimension dans la grille « À la demande ». */
  codes?: string[]; dim?: DimInfo;
  /** Article générique dont celui-ci est une déclinaison : un code générique saisi ouvre la grille de ses déclinaisons. */
  gen?: { id: string; sku: string; name: string };
};

const s = (n: number) => (n > 1 ? "s" : "");
const CLE = "etiquettes_modele"; // choix de l'utilisateur : modèle et 1re étiquette
/** Anciens réglages (format seul) → modèle proposé le plus proche. */
const ANCIENS: Record<string, string> = { "a4-3x8": "std-codebarre", "a4-4x10": "std-prix", "a4-2x7": "std-rayon", "rl-50x30": "std-rouleau", "rl-40x25": "std-textile" };
export type LotRow = { reception: number; date: string; fournisseur: string; lignes: { id: string; qte: number }[] };
/** Pièce dont on peut éditer les étiquettes (GYL 10 déc. : « éditer les étiquettes par document, à savoir une réception »). */
export type PieceEtq = { type: TypePieceEtq; id: string; ref: string; num: number; date: string; tiers: string; nb: number; qte: number; sous?: string };
const TYPES_PIECE: [TypePieceEtq, string][] = [["commande", "Commandes fournisseurs"], ["annonce", "Annonces de livraison"], ["reception", "Réceptions"], ["facture", "Factures et avoirs fournisseurs"], ["transfert", "Transferts"]];
type Mode = "piece" | "demande" | "famille" | "fournisseur";
const MODES: [Mode, string][] = [["piece", "Par pièce"], ["demande", "À la demande"], ["famille", "Par famille"], ["fournisseur", "Par fournisseur"]];

export function EtiquettesForm({ rows, commerce, modelesEntreprise, lots, pieces = [], modeInitial = "demande", reception, gerant, dimOpts }: { rows: EtqRow[]; commerce: string; modelesEntreprise: unknown; lots: LotRow[]; pieces?: PieceEtq[]; modeInitial?: Mode; reception?: number; gerant: boolean; dimOpts?: DimOpts }) {
  // ---- 1. Choix des articles ----
  const [mode, setMode] = useState<Mode>(modeInitial);
  const [q, setQ] = useState("");
  const [famille, setFamille] = useState("");
  const [fourn, setFourn] = useState("");
  const [inactifs, setInactifs] = useState(false);
  // Articles en promotion ou non (GYL 10 déc.) ; le prix promotionnel vient des promotions en vigueur.
  const [promoF, setPromoF] = useState<"" | "promo" | "hors">("");
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const lotInit = reception ? lots.find((l) => l.reception === reception) : undefined;
  const [liste, setListe] = useState<{ id: string; qte: number }[]>(() => (lotInit ? lotInit.lignes.filter((x) => byId.has(x.id)) : []));
  const [lotsCharges, setLotsCharges] = useState<number[]>(lotInit ? [lotInit.reception] : []);
  const [lotsImprimes, setLotsImprimes] = useState<number[]>([]);
  const fusionner = (lignes: { id: string; qte: number }[]) => setListe((ls) => {
    const m = new Map(ls.map((x) => [x.id, x.qte]));
    for (const x of lignes) if (byId.has(x.id)) m.set(x.id, Math.min(999, (m.get(x.id) ?? 0) + x.qte));
    return [...m].map(([id, qte]) => ({ id, qte }));
  });
  const lotsVisibles = lots.filter((l) => !lotsImprimes.includes(l.reception));
  const enAttente = new Set(lotsVisibles.map((l) => l.reception));

  // ---- Par pièce ----
  const [typePiece, setTypePiece] = useState<TypePieceEtq>("reception");
  const [qp, setQp] = useState("");
  const [attenteSeule, setAttenteSeule] = useState(false);
  const [chargees, setChargees] = useState<string[]>(() => (lotInit ? [`reception:${lotInit.reception}`] : []));
  const [chargement, setChargement] = useState("");
  // Réceptions dont le lot d'étiquettes n'est plus dans la liste des pièces (au-delà de 6 mois) : on les montre quand même.
  const piecesTout = useMemo(() => {
    const connues = new Set(pieces.filter((x) => x.type === "reception").map((x) => x.num));
    const extra: PieceEtq[] = lots.filter((l) => !connues.has(l.reception)).map((l) => ({ type: "reception", id: "", ref: "R" + String(l.reception).padStart(5, "0"), num: l.reception, date: l.date, tiers: l.fournisseur, nb: l.lignes.length, qte: l.lignes.reduce((t, x) => t + x.qte, 0) }));
    return [...extra, ...pieces];
  }, [pieces, lots]);
  const qpn = qp.trim().toLowerCase();
  const piecesVues = piecesTout
    .filter((x) => x.type === typePiece)
    .filter((x) => !attenteSeule || (x.type === "reception" && enAttente.has(x.num)))
    .filter((x) => !qpn || `${x.ref} ${x.tiers}`.toLowerCase().includes(qpn))
    .sort((a, b) => Number(b.type === "reception" && enAttente.has(b.num)) - Number(a.type === "reception" && enAttente.has(a.num)) || b.date.localeCompare(a.date))
    .slice(0, 300);
  const cleP = (x: PieceEtq) => `${x.type}:${x.type === "reception" ? x.num : x.id}`;
  const chargerPiece = async (x: PieceEtq) => {
    const lot = x.type === "reception" ? lotsVisibles.find((l) => l.reception === x.num) : undefined;
    setChargement(cleP(x));
    try {
      if (lot) { fusionner(lot.lignes); setLotsCharges((c) => [...new Set([...c, lot.reception])]); }
      else if (x.id) fusionner(await lignesPiece(x.type, x.id));
      setChargees((c) => [...c, cleP(x)]);
    } finally { setChargement(""); }
  };

  const base = rows.filter((r) => inactifs || r.active);
  const familles = useMemo(() => [...new Set(rows.map((r) => r.famille).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const fournisseurs = useMemo(() => [...new Set(rows.map((r) => r.fournisseur).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fr")), [rows]);
  const enPromo = (r: EtqRow) => r.promoCents != null && r.promoCents < r.priceCents;
  const filtreP = (rs: EtqRow[]) => (promoF === "promo" ? rs.filter(enPromo) : promoF === "hors" ? rs.filter((r) => !enPromo(r)) : rs);
  const candidats =
    mode === "famille" ? (famille ? filtreP(base.filter((r) => r.famille === famille)) : [])
    : mode === "fournisseur" ? (fourn ? filtreP(base.filter((r) => r.fournisseur === fourn)) : [])
    : [];
  const nbPromo = useMemo(() => rows.filter((r) => r.promoCents != null && r.promoCents < r.priceCents).length, [rows]);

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
  const vider = () => { setListe([]); setChargees([]); setLotsCharges([]); };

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

  // Pleine largeur (GYL 10 déc.) : l'écran tient dans la fenêtre, chaque colonne défile ; la planche A4 est réduite à la largeur de l'aperçu.
  const colsRef = useRef<HTMLDivElement>(null);
  const apercuRef = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    const cols = colsRef.current, ap = apercuRef.current;
    if (!cols || !ap) return;
    const caler = () => {
      cols.style.setProperty("--etq-top", `${Math.round(cols.getBoundingClientRect().top + window.scrollY)}px`);
      const largeur = f.planche ? 210 * 3.7795 : f.w * 3.7795 * 2.2;
      setZoom(Math.max(0.35, Math.min(1, (ap.clientWidth - 22) / largeur)));
    };
    caler();
    const ro = new ResizeObserver(caler); ro.observe(ap); ro.observe(cols);
    window.addEventListener("resize", caler);
    return () => { ro.disconnect(); window.removeEventListener("resize", caler); };
  }, [f.planche, f.w]);

  const imprimer = () => {
    const w = window.open("", "_blank", "width=900,height=700");
    if (!w) return;
    w.document.write(documentImpression(m, htmlPlanches(m, etiquettes.map((r) => htmlEtiquette(m, r, commerce)), debut)));
    w.document.close();
    if (lotsCharges.length) { marquerImprimes(lotsCharges).catch(() => {}); setLotsImprimes([...lotsImprimes, ...lotsCharges]); setLotsCharges([]); }
  };

  return (
    <div className="se-page etq-page">
      <div className="etq-cols" ref={colsRef}>
        <div className={`etq-gauche${mode === "demande" ? " etq-demande" : ""}`}>
          <section className="card etq-choix">
            <div className="etq-barre">
              <div className="cf-kind etq-mode" role="radiogroup" aria-label="Choix des articles">
                {MODES.map(([k, l]) => (
                  <label key={k} className={mode === k ? "on" : ""}><input type="radio" name="etq-mode" checked={mode === k} onChange={() => setMode(k)} />{l}</label>
                ))}
              </div>
              {mode === "piece" && (
                <>
                  <select value={typePiece} onChange={(e) => setTypePiece(e.target.value as TypePieceEtq)} aria-label="Type de pièce">
                    {TYPES_PIECE.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  <input type="search" placeholder="N° ou fournisseur" value={qp} onChange={(e) => setQp(e.target.value)} aria-label="Rechercher une pièce" />
                  {typePiece === "reception" && lotsVisibles.length > 0 && <label className="chk se-chk"><input type="checkbox" checked={attenteSeule} onChange={(e) => setAttenteSeule(e.target.checked)} /><span>À imprimer seulement</span></label>}
                </>
              )}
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
              {mode !== "piece" && mode !== "demande" && (
                <select value={promoF} onChange={(e) => setPromoF(e.target.value as typeof promoF)} aria-label="Promotion" data-promo={nbPromo}>
                  <option value="">En promo et hors promo</option>
                  <option value="promo">En promotion ({nbPromo})</option>
                  <option value="hors">Hors promotion</option>
                </select>
              )}
              {mode !== "piece" && mode !== "demande" && <label className="chk se-chk"><input type="checkbox" checked={inactifs} onChange={(e) => setInactifs(e.target.checked)} /><span>Inclure les inactifs</span></label>}
              {candidats.length > 0 && (
                <button type="button" className="btn btn-primary" onClick={() => ajouter(candidats)}>
                  Ajouter {mode === "demande" ? "tous les résultats" : `les ${candidats.length} article${s(candidats.length)}`}
                </button>
              )}
              {mode !== "piece" && lotsVisibles.length > 0 && (
                <button type="button" className="btn etq-attente" onClick={() => { setMode("piece"); setTypePiece("reception"); setAttenteSeule(true); }}>
                  {lotsVisibles.length} réception{s(lotsVisibles.length)} à étiqueter
                </button>
              )}
            </div>
            {mode === "demande" && <GrilleEtiquettes rows={rows} liste={liste} setListe={setListe} qteDe={qteDe} dimOpts={dimOpts} enPromo={enPromo} />}
            {mode === "piece" && (
              <div className="se-scroll etq-cand etq-pieces">
                <table className="list se-table">
                  <thead><tr><th>N°</th><th>Date</th><th>{typePiece === "transfert" ? "Trajet" : "Fournisseur"}</th><th className="num">Art.</th><th className="num">Qté</th><th /></tr></thead>
                  <tbody>
                    {piecesVues.map((x) => {
                      const att = x.type === "reception" && enAttente.has(x.num);
                      return (
                        <tr key={cleP(x)}>
                          <td><b>{x.ref}</b>{att && <span className="badge etq-badge-att">À imprimer</span>}{x.sous && x.type === "facture" && x.sous !== "Facture fournisseur" && <small className="muted"> {x.sous.replace("Avoir fournisseur ", "avoir ")}</small>}</td>
                          <td>{new Date(x.date).toLocaleDateString("fr-FR")}</td><td>{x.tiers}</td>
                          <td className="num">{x.nb}</td><td className="num">{x.qte.toLocaleString("fr-FR")}</td>
                          <td className="num">{chargees.includes(cleP(x)) ? <span className="muted">dans la liste</span> : <button type="button" className="btn" disabled={chargement === cleP(x)} onClick={() => chargerPiece(x)}>Ajouter</button>}</td>
                        </tr>
                      );
                    })}
                    {piecesVues.length === 0 && <tr><td colSpan={6} className="muted">Aucune pièce sur les 6 derniers mois.</td></tr>}
                  </tbody>
                </table>
              </div>
            )}
            {candidats.length > 0 && (
              <div className="se-scroll etq-cand">
                <table className="list se-table">
                  <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th>Famille</th><th>Fournisseur</th><th className="num">Prix</th><th className="num">Stock</th><th /></tr></thead>
                  <tbody>
                    {candidats.map((r) => (
                      <tr key={r.id} onClick={() => ajouter([r])}>
                        <td>{r.sku}</td><td>{r.name}</td><td>{r.code || <span className="muted">—</span>}</td><td>{r.famille}</td><td>{r.fournisseur}</td>
                        <td className="num">{enPromo(r) ? <><s className="muted">{euros(r.priceCents)}</s> <b>{euros(r.promoCents!)}</b></> : euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                        <td className="num">{liste.some((x) => x.id === r.id) ? <span className="muted">ajouté</span> : <button type="button" className="btn">+ Ajouter</button>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {(mode === "famille" || mode === "fournisseur") && ((mode === "famille" && famille) || (mode === "fournisseur" && fourn)) && !candidats.length && <p className="muted">Aucun article pour ce choix.</p>}
          </section>

          <section className="card etq-liste">
            <div className="etq-barre">
              <h2 className="se-h">Étiquettes à imprimer <span className="badge" data-total={total}>{total} étiquette{s(total)}</span></h2>
              <span className="etq-sep" />
              <span>Qté par article</span>
              <input className="etq-qte" inputMode="numeric" value={qteDef} onChange={(e) => setQteDef(e.target.value)} disabled={selonStock} aria-label="Quantité par article" />
              <label className="chk se-chk"><input type="checkbox" checked={selonStock} onChange={(e) => setSelonStock(e.target.checked)} /><span>Selon le stock</span></label>
              <button type="button" className="btn" onClick={appliquerQte} disabled={!liste.length}>Appliquer à tout</button>
              {liste.length > 0 && <button type="button" className="btn" onClick={vider}>Vider la liste</button>}
            </div>
            {mode === "demande" ? null : liste.length ? (
              <div className="se-scroll etq-liste-scroll">
                <table className="list se-table">
                  <thead><tr><th>Code</th><th>Libellé</th><th>Code-barres</th><th className="num">Prix</th><th className="num">Stock</th><th className="num">Étiquettes</th><th /></tr></thead>
                  <tbody>
                    {liste.map((x) => {
                      const r = byId.get(x.id)!;
                      return (
                        <tr key={x.id}>
                          <td>{r.sku}</td><td>{r.name}{r.dims ? <small className="muted"> {r.dims}</small> : null}</td>
                          <td>{r.code ? r.code : <span className="err-txt">aucun</span>}{r.code && !ean13Valide(r.code) && <small className="muted"> (pas EAN 13)</small>}</td>
                          <td className="num">{enPromo(r) ? <><s className="muted">{euros(r.priceCents)}</s> <b>{euros(r.promoCents!)}</b></> : euros(r.priceCents)}</td><td className="num">{r.stock ?? "—"}</td>
                          <td className="num"><input className="etq-qte" inputMode="numeric" value={x.qte} onChange={(e) => setQte(x.id, e.target.value)} aria-label={`Étiquettes pour ${r.name}`} /></td>
                          <td className="num"><button type="button" className="btn" onClick={() => retirer(x.id)} aria-label={`Retirer ${r.name}`}>Retirer</button></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="muted">Aucun article dans la liste.</p>}
            {sansCode > 0 && <p className="err-txt">{sansCode} article{s(sansCode)} sans code-barres EAN 13 : le code est imprimé en clair, sans barres.</p>}
          </section>
        </div>

        <section className="card etq-droite">
          <div className="etq-barre etq-modele">
            <select style={{ minWidth: "max-content" }} value={choix.modele} onChange={(e) => choisir(e.target.value)} aria-label="Modèle d'étiquette">
              <optgroup label="Modèles proposés">{MODELES_DEFAUT.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
              {persos.length > 0 && <optgroup label="Modèles de l'entreprise">{persos.map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>}
            </select>
            <span className="etq-sep" />
            <button type="button" className="btn btn-primary" disabled={!total} onClick={imprimer}>Imprimer {total} étiquette{s(total)}</button>
          </div>
          <div className={`etq-apercu${f.planche ? " a4" : ""}`} ref={apercuRef}>
            <style>{cssModele(m, ".etq-apercu")}</style>
            {f.planche
              ? <div className="etq-feuille" style={{ padding: `${g.mh}mm 0 0 ${g.mg}mm`, zoom }} dangerouslySetInnerHTML={{ __html: pagesApercu[0] ?? "" }} />
              : <div className="etq-rouleau" dangerouslySetInnerHTML={{ __html: donnees.slice(0, 6).map((r) => htmlEtiquette(m, r, commerce)).join("") }} />}
          </div>
          <div className="etq-barre etq-note">
            <span className="muted">{f.planche ? `A4 · ${f.cols} × ${f.rows} · ${f.w} × ${f.h} mm` : `Rouleau · ${f.w} × ${f.h} mm`}{" · "}{!total ? "aperçu avec un article exemple" : nbPages > 1 ? `aperçu de la 1re ${f.planche ? "planche" : "étiquette"}, ${nbPages} ${f.planche ? "planches" : "étiquettes"} à imprimer` : f.planche ? "1 planche" : "1 étiquette"}</span>
            <span className="etq-sep" />
            {f.planche && (
              <label className="etq-debut">Commencer à l&apos;étiquette n°
                <input inputMode="numeric" value={choix.debut} onChange={(e) => { const c = { ...choix, debut: Math.max(1, Math.min(f.cols * f.rows, Number(e.target.value) || 1)) }; setChoix(c); ecrirePreference(CLE, c).catch(() => {}); }} aria-label="Première étiquette" />
              </label>
            )}
            {gerant && <a className="btn" href="/app/parametres/etiquettes">Régler les modèles</a>}
          </div>
        </section>
      </div>
    </div>
  );
}
