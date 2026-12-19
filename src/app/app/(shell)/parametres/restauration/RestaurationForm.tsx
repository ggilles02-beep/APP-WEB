"use client";
import { FUSEAU } from "@/lib/fuseau";
import { useRef, useState } from "react";

type Row = { id: string; date: string; origine: string; fichier: string; taille: number; chiffree: boolean; restauree: string; destinations: string };
type Apercu = { ok: boolean; erreur?: string; phrase?: boolean; chiffree?: boolean; empreinte?: string; memeEspace?: boolean; date?: string; nom?: string; version?: number; controle?: boolean; lignes?: number; articles?: number; tickets?: number; clients?: number; utilisateurs?: number; mouvements?: number };
const taille = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(n / 1024))} Ko`);

export function RestaurationForm({ rows, choisi }: { rows: Row[]; choisi: string }) {
  const form = useRef<HTMLFormElement>(null);
  const [source, setSource] = useState<"histo" | "fichier">(choisi || rows.length ? "histo" : "fichier");
  const [id, setId] = useState(choisi || rows[0]?.id || "");
  const [ap, setAp] = useState<Apercu | null>(null);
  const [enCours, setEnCours] = useState(false);
  const r = rows.find((x) => x.id === id);

  async function verifier() {
    setEnCours(true); setAp(null);
    const f = new FormData(form.current!);
    if (source === "histo") f.delete("fichier"); else f.delete("id");
    try { setAp(await (await fetch("/app/sauvegardes/analyser", { method: "POST", body: f })).json()); }
    catch { setAp({ ok: false, erreur: "Vérification impossible." }); }
    setEnCours(false);
  }
  const pret = ap?.ok && ap.memeEspace;

  return (
    <form ref={form} method="post" action="/app/sauvegardes/restaurer" encType="multipart/form-data" className="rt" onChange={(e) => { if ((e.target as HTMLElement).getAttribute("name") !== "confirmation" && (e.target as HTMLElement).getAttribute("name") !== "motDePasse") setAp(null); }}
      onSubmit={(e) => { if (!pret) e.preventDefault(); }}>
      <fieldset className="sv-bloc rt-source">
        <legend>1. Sauvegarde à restaurer</legend>
        <label className="chk"><input type="radio" name="source" checked={source === "histo"} onChange={() => setSource("histo")} disabled={!rows.length} /><span>Sauvegarde enregistrée ({rows.length})</span></label>
        <label className="chk"><input type="radio" name="source" checked={source === "fichier"} onChange={() => setSource("fichier")} /><span>Fichier (clé USB, disque externe, téléchargement)</span></label>
        {source === "histo" ? (
          <div className="grille-scroll rt-liste">
            <table className="list">
              <thead><tr><th /><th>Date</th><th>Origine</th><th className="r">Taille</th><th>Où</th><th /></tr></thead>
              <tbody>
                {rows.map((x) => (
                  <tr key={x.id} className={x.id === id ? "sel" : ""} onClick={() => { setId(x.id); setAp(null); }}>
                    <td><input type="radio" name="id" value={x.id} checked={x.id === id} onChange={() => setId(x.id)} aria-label={`Sauvegarde du ${x.date}`} /></td>
                    <td>{x.date}</td><td>{x.origine}{x.restauree && <small className="muted"> · restaurée le {x.restauree}</small>}</td>
                    <td className="r">{taille(x.taille)}{x.chiffree && " 🔒"}</td><td>{x.destinations}</td><td className="muted rt-fic">{x.fichier}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <input type="file" name="fichier" accept=".gz,.cwsave,.json" required />}
        <input type="password" name="phrase" placeholder={source === "histo" && r && !r.chiffree ? "Phrase secrète (non chiffrée)" : "Phrase secrète si chiffrée"} aria-label="Phrase secrète" autoComplete="off" className="rt-phrase" />
        <button type="button" className="btn btn-sm" onClick={verifier} disabled={enCours || (source === "histo" && !id)} id="rt-verifier">{enCours ? "Vérification…" : "2. Vérifier et voir le contenu"}</button>
      </fieldset>

      {ap && (
        <fieldset className={`sv-bloc rt-apercu ${ap.ok ? "" : "ko"}`} aria-live="polite">
          <legend>Contenu</legend>
          {ap.ok ? (
            <div className="rt-grille">
              <span>Date <b>{new Date(ap.date!).toLocaleString("fr-FR", { timeZone: FUSEAU })}</b></span>
              <span>Espace <b>{ap.nom}</b></span>
              <span>Format <b>v{ap.version}</b></span>
              <span>Intégrité <b className="ok">{ap.chiffree ? "chiffrement AES-GCM vérifié" : "OK"}{ap.controle ? " · contrôle SHA-256 OK" : ""}</b></span>
              <span>Articles <b>{ap.articles}</b></span><span>Tickets <b>{ap.tickets}</b></span><span>Clients et fournisseurs <b>{ap.clients}</b></span><span>Utilisateurs <b>{ap.utilisateurs}</b></span><span>Lignes en tout <b>{ap.lignes}</b></span>
              <span className="muted rt-emp" title={ap.empreinte}>SHA-256 {ap.empreinte?.slice(0, 16)}…</span>
              {!ap.memeEspace && <span className="error">Cette sauvegarde vient d&apos;un autre espace : restauration impossible ici.</span>}
            </div>
          ) : <span className="error">{ap.erreur}</span>}
        </fieldset>
      )}

      <fieldset className="sv-bloc rt-confirme" disabled={!pret}>
        <legend>3. Restaurer</legend>
        <span className="rt-alerte">Toutes les données actuelles de l&apos;espace seront remplacées. L&apos;état actuel est sauvegardé automatiquement juste avant.</span>
        <input name="confirmation" placeholder="Tape RESTAURER" aria-label="Tape RESTAURER" autoComplete="off" required />
        <input type="password" name="motDePasse" placeholder="Ton mot de passe" aria-label="Ton mot de passe" autoComplete="current-password" required />
        <button className="btn btn-sm btn-danger" id="rt-restaurer">Restaurer</button>
      </fieldset>
    </form>
  );
}
