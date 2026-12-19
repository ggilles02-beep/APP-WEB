"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { Correspondance, LigneVerifiee } from "@/lib/import-receptions";
import { creerReceptionsImport, lireFichierReceptions, verifierImportReceptions } from "./actions";

type Champ = { key: string; label: string; requis: boolean };
const eur = (c: number | null) => (c == null ? "" : (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" }));

/** Import de réceptions : fichier → correspondance des colonnes → aperçu avec erreurs → création. */
export function ImportReceptions({ champs, fournisseurs, cible = "reception" }: { champs: Champ[]; fournisseurs: string[]; cible?: "reception" | "annonce" }) {
  const nomPiece = cible === "annonce" ? "annonce(s) de livraison" : "réception(s)";
  const [pending, start] = useTransition();
  const [erreur, setErreur] = useState("");
  const [fichier, setFichier] = useState<{ entetes: string[]; lignes: string[][]; nom: string } | null>(null);
  const [corr, setCorr] = useState<Correspondance>({});
  const [defauts, setDefauts] = useState({ fournisseur: "", bon: "" });
  const [majPrix, setMajPrix] = useState(true);
  const [verif, setVerif] = useState<LigneVerifiee[] | null>(null);
  const [fini, setFini] = useState<{ receptions: string[]; lignes: number; ignorees: number; aSaisir?: { id: string; ref: string }[]; rapport?: string } | null>(null);
  const [seulErreurs, setSeulErreurs] = useState(false);

  const lire = (fd: FormData) => start(async () => {
    setErreur(""); setVerif(null); setFini(null);
    const r = await lireFichierReceptions(fd);
    if ("erreur" in r) { setErreur(r.erreur); return; }
    setFichier(r); setCorr(r.correspondance);
  });
  const verifier = () => fichier && start(async () => { setErreur(""); setVerif(await verifierImportReceptions(fichier.lignes, corr, defauts)); });
  const creer = () => fichier && start(async () => {
    const r = await creerReceptionsImport(fichier.lignes, corr, defauts, majPrix, fichier.nom, cible);
    if ("erreur" in r) setErreur(r.erreur); else { setFini(r); setVerif(null); setFichier(null); }
  });
  const manque = champs.filter((c) => c.requis && corr[c.key as keyof Correspondance] === undefined);
  const nbErr = verif?.filter((l) => l.erreur).length ?? 0;
  const groupes = verif ? new Set(verif.filter((l) => !l.erreur).map((l) => `${l.fournisseur} · ${l.bon || "sans n° de bon"}`)) : new Set<string>();

  return (
    <div className="imp-rec">
      {fini && (
        <p className="ok">✅ {fini.receptions.length} {nomPiece} créée(s) : {fini.receptions.join(", ")} ({fini.lignes} ligne(s), {fini.ignorees} ignorée(s)). {cible === "annonce" ? <>Le stock bougera à la réception. <Link href="/app/achats/annonces">Voir les annonces</Link></> : <>Le stock est à jour. <Link href="/app/stock/receptions">Voir les réceptions</Link></>}{fini.rapport && <> · <Link href={`/app/rapport?id=${fini.rapport}&retour=${encodeURIComponent(cible === "annonce" ? "/app/achats/annonces" : "/app/stock/receptions")}`}>Rapport d&apos;import imprimable</Link></>}</p>
      )}
      {fini?.aSaisir?.length ? <p className="error">Numéros de série à saisir : {fini.aSaisir.map((x) => <Link key={x.id} href={`/app/stock/series/saisie?reception=${x.id}`} style={{ marginRight: ".5rem" }}>{x.ref}</Link>)}</p> : null}
      {erreur && <p className="error">{erreur}</p>}
      <form action={lire} className="card">
        <h2 style={{ marginTop: 0 }}>1. Fichier</h2>
        <div className="row" style={{ gap: ".6rem", flexWrap: "wrap" }}>
          <input type="file" name="fichier" accept=".csv,.txt,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required aria-label="Fichier à importer" />
          <button className="btn btn-primary" disabled={pending}>Lire le fichier</button>
          <a className="btn" href="/app/achats-import-modele">⬇ Modèle de fichier (CSV)</a>
        </div>
        <p className="muted" style={{ marginBottom: 0 }}>CSV (séparateur ; , ou tabulation) ou Excel .xlsx, première feuille, une ligne d&apos;en-tête. Une {cible === "annonce" ? "annonce" : "réception"} est créée par fournisseur et n° de bon.</p>
      </form>

      {fichier && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>2. Correspondance des colonnes <small className="muted">· {fichier.nom}, {fichier.lignes.length} ligne(s)</small></h2>
          <div className="imp-corr">
            {champs.map((c) => (
              <div key={c.key} className="field" style={{ margin: 0 }}>
                <label htmlFor={`c-${c.key}`}>{c.label}{c.requis ? " *" : ""}</label>
                <select id={`c-${c.key}`} value={corr[c.key as keyof Correspondance] ?? ""} onChange={(e) => { setVerif(null); setCorr((x) => ({ ...x, [c.key]: e.target.value === "" ? undefined : Number(e.target.value) })); }}>
                  <option value="">— Aucune colonne —</option>
                  {fichier.entetes.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </div>
            ))}
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="d-fourn">Fournisseur si la colonne est vide</label>
              <input id="d-fourn" list="imp-fourn" value={defauts.fournisseur} onChange={(e) => { setVerif(null); setDefauts((d) => ({ ...d, fournisseur: e.target.value })); }} />
              <datalist id="imp-fourn">{fournisseurs.map((f) => <option key={f} value={f} />)}</datalist>
            </div>
            <div className="field" style={{ margin: 0 }}>
              <label htmlFor="d-bon">N° de bon si la colonne est vide</label>
              <input id="d-bon" value={defauts.bon} onChange={(e) => { setVerif(null); setDefauts((d) => ({ ...d, bon: e.target.value })); }} />
            </div>
          </div>
          {cible === "reception" && <label className="chk" style={{ marginTop: ".6rem" }}><input type="checkbox" checked={majPrix} onChange={(e) => setMajPrix(e.target.checked)} /><span>Mettre à jour le prix d&apos;achat des articles avec le prix du fichier</span></label>}
          <div className="grille-scroll" style={{ maxHeight: 180, marginTop: ".6rem" }}>
            <table className="list grille-saisie"><thead><tr>{fichier.entetes.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
              <tbody>{fichier.lignes.slice(0, 5).map((l, i) => <tr key={i}>{fichier.entetes.map((_, j) => <td key={j}>{l[j] ?? ""}</td>)}</tr>)}</tbody></table>
          </div>
          {manque.length > 0 && <p className="error">Choisis la colonne : {manque.map((c) => c.label).join(", ")}.</p>}
          <button type="button" className="btn btn-primary" style={{ marginTop: ".6rem" }} disabled={pending || manque.length > 0} onClick={verifier}>Vérifier les lignes</button>
        </div>
      )}

      {verif && (
        <div className="card" style={{ marginTop: "1rem" }}>
          <h2 style={{ marginTop: 0 }}>3. Aperçu</h2>
          <div className="stats">
            <div className="card stat"><div className="muted">Lignes valides</div><div className="value">{verif.length - nbErr}</div></div>
            <div className="card stat"><div className="muted">Lignes en erreur (ignorées)</div><div className="value" style={{ color: nbErr ? "#dc2626" : undefined }}>{nbErr}</div></div>
            <div className="card stat"><div className="muted">{cible === "annonce" ? "Annonces à créer" : "Réceptions à créer"}</div><div className="value">{groupes.size}</div><div className="muted" style={{ fontSize: ".8rem" }}>{[...groupes].slice(0, 4).join(" ; ")}</div></div>
          </div>
          {nbErr > 0 && <label className="chk"><input type="checkbox" checked={seulErreurs} onChange={(e) => setSeulErreurs(e.target.checked)} /><span>Afficher seulement les lignes en erreur</span></label>}
          <div className="grille-scroll" style={{ maxHeight: 360 }}>
            <table className="list grille-saisie">
              <thead><tr><th>Ligne</th><th>Code</th><th>Dimension</th><th>Article trouvé</th><th className="num">Quantité</th><th className="num">Prix HT</th><th>Fournisseur</th><th>N° de bon</th><th>Contrôle</th></tr></thead>
              <tbody>
                {verif.filter((l) => !seulErreurs || l.erreur).slice(0, 1000).map((l) => (
                  <tr key={l.n} className={l.erreur ? "imp-err" : undefined}>
                    <td>{l.n}</td><td>{l.code}</td><td>{l.dimension}</td><td>{l.article ?? ""}</td>
                    <td className="num">{Number.isFinite(l.qte) ? l.qte.toLocaleString("fr-FR") : "?"}</td><td className="num">{eur(l.prixCents)}</td>
                    <td>{l.fournisseur}</td><td>{l.bon}</td><td>{l.erreur ? <b style={{ color: "#dc2626" }}>⚠ {l.erreur}</b> : "✓"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button type="button" className="btn btn-primary" style={{ marginTop: ".6rem" }} disabled={pending || verif.length === nbErr} onClick={creer}>
            Créer {groupes.size} {nomPiece} avec {verif.length - nbErr} ligne(s)
          </button>
        </div>
      )}
    </div>
  );
}
