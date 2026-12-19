"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { definirProfilDefaut, enregistrerProfil, listerProfils, supprimerProfil, type ConfigProfil, type ProfilVu } from "@/app/app/profils-actions";

/** Query de l'écran : adresse actuelle, avec les cases « articles simples / génériques / dimensionnés » lues à l'écran (mémorisées sinon hors adresse). */
function queryActuelle() {
  const q = new URLSearchParams(window.location.search);
  q.delete("af"); q.delete("affm");
  const cases = [...document.querySelectorAll<HTMLInputElement>("input[name=af]")];
  if (cases.length) { q.set("affm", "1"); for (const c of cases) if (c.checked) q.append("af", c.value); }
  return q.toString();
}

/** Profils d'affichage nommés : privé (créateur + administrateur) ou public (tout le monde), avec un profil par défaut par utilisateur. */
export function ProfilsAffichage({ tableId, colonnes, tri, entete, appliquer }: { tableId: string; colonnes: string[]; tri: ConfigProfil["tri"]; entete: string; appliquer: (c: ConfigProfil) => void }) {
  const router = useRouter();
  const [profils, setProfils] = useState<ProfilVu[]>([]);
  const [defaut, setDefaut] = useState<string | null>(null);
  const [choisi, setChoisi] = useState("");
  const [fenetre, setFenetre] = useState(false);
  const [nom, setNom] = useState("");
  const [pub, setPub] = useState(false);
  const [msg, setMsg] = useState("");
  const dejaApplique = useRef(false);
  // Clic en dehors ou Échap : ferme la fenêtre d'enregistrement (le nom saisi est gardé).
  useEffect(() => {
    if (!fenetre) return;
    const clic = (e: MouseEvent) => { const t = e.target as HTMLElement | null; if (t && !t.closest(".tc-pop") && !t.closest("button")) setFenetre(false); };
    const clavier = (e: KeyboardEvent) => { if (e.key === "Escape") setFenetre(false); };
    document.addEventListener("mousedown", clic); document.addEventListener("keydown", clavier);
    return () => { document.removeEventListener("mousedown", clic); document.removeEventListener("keydown", clavier); };
  }, [fenetre]);

  const charger = async () => { const r = await listerProfils(tableId); setProfils(r.profils); setDefaut(r.defaut); return r; };
  const charge = (p: ProfilVu) => {
    appliquer(p.config);
    const courant = new URLSearchParams(window.location.search).toString();
    if (p.config.query !== courant) router.push(`${window.location.pathname}${p.config.query ? `?${p.config.query}` : ""}`);
  };
  useEffect(() => {
    void (async () => {
      const r = await charger();
      // Profil par défaut : appliqué à l'ouverture de l'écran, seulement quand aucun filtre n'est dans l'adresse.
      if (!dejaApplique.current && r.defaut && !window.location.search) {
        dejaApplique.current = true;
        const p = r.profils.find((x) => x.id === r.defaut);
        if (p) { setChoisi(p.id); charge(p); }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tableId]);

  const courant = profils.find((p) => p.id === choisi);
  const config = (): ConfigProfil => ({ colonnes, tri, query: queryActuelle(), entete });
  const sauver = async (id?: string) => {
    setMsg("");
    const r = await enregistrerProfil(tableId, { id, nom: id ? courant!.nom : nom, public: id ? courant!.public : pub, config: config() });
    if (!r.ok) { setMsg(r.erreur ?? "Erreur"); return; }
    await charger(); if (r.id) setChoisi(r.id); setFenetre(false); setNom("");
  };
  return (
    <span className="row" style={{ gap: ".3rem", alignItems: "center", position: "relative", zIndex: 40 }}>
      <select aria-label="Profil d'affichage" value={choisi} onChange={(e) => { setChoisi(e.target.value); const p = profils.find((x) => x.id === e.target.value); if (p) charge(p); }} style={{ width: "11rem" }}>
        <option value="">Profil d&apos;affichage…</option>
        {profils.map((p) => <option key={p.id} value={p.id}>{p.nom}{p.public ? " · public" : " · privé"}{defaut === p.id ? " ★" : ""}</option>)}
      </select>
      {courant?.modifiable && <button type="button" className="btn" onClick={() => void sauver(courant.id)} title="Remplacer ce profil par l'affichage actuel">Mettre à jour</button>}
      {courant && <button type="button" className="btn" onClick={async () => { await definirProfilDefaut(tableId, defaut === courant.id ? null : courant.id); await charger(); }}>{defaut === courant.id ? "Retirer par défaut" : "Par défaut"}</button>}
      {courant?.modifiable && <button type="button" className="btn" onClick={async () => { const r = await supprimerProfil(tableId, courant.id); if (!r.ok) setMsg(r.erreur ?? ""); setChoisi(""); await charger(); }}>Supprimer</button>}
      <button type="button" className="btn" onClick={() => { setFenetre((f) => !f); setMsg(""); }}>Enregistrer sous…</button>
      {fenetre && (
        <div className="tc-pop" role="dialog" aria-label="Enregistrer le profil" style={{ width: 300 }}>
          <div className="field"><label htmlFor="pa-nom">Nom du profil</label><input id="pa-nom" value={nom} onChange={(e) => setNom(e.target.value)} maxLength={60} autoFocus /></div>
          <div className="field"><label htmlFor="pa-vis">Visibilité</label>
            <select id="pa-vis" value={pub ? "public" : "prive"} onChange={(e) => setPub(e.target.value === "public")}>
              <option value="prive">Privé (moi et l&apos;administrateur)</option>
              <option value="public">Public (tout le monde)</option>
            </select>
          </div>
          <div className="row" style={{ gap: ".4rem", justifyContent: "flex-end" }}>
            <button type="button" className="btn" onClick={() => setFenetre(false)}>Annuler</button>
            <button type="button" className="btn" style={{ fontWeight: 700 }} onClick={() => void sauver()}>Enregistrer</button>
          </div>
        </div>
      )}
      {msg && <span className="error" role="alert">{msg}</span>}
    </span>
  );
}
