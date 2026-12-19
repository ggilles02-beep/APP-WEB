"use client";

import { useEffect, useState } from "react";
import { Maximize2, Minimize2, Power, X } from "lucide-react";
import { arreterServeurLocal } from "@/app/app/fenetre-actions";

/**
 * Commandes de fenêtre en haut à droite (logiciel installé sur un poste, GYL 11 déc.) :
 * plein écran / fenêtré (en fenêtré, Windows affiche ses boutons Réduire et Fermer) et Quitter.
 * Une page web ne peut pas réduire sa fenêtre elle-même.
 */
export function CommandesFenetre({ arret, compact = false }: { arret: boolean; compact?: boolean }) {
  const [plein, setPlein] = useState(false);
  const [quitter, setQuitter] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    const maj = () => setPlein(!!document.fullscreenElement || (window.innerHeight >= screen.height - 1 && window.innerWidth >= screen.width - 1));
    maj();
    document.addEventListener("fullscreenchange", maj);
    window.addEventListener("resize", maj);
    return () => { document.removeEventListener("fullscreenchange", maj); window.removeEventListener("resize", maj); };
  }, []);
  async function basculer() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (plein) setMsg("Touche F11 pour sortir du plein écran.");
      else await document.documentElement.requestFullscreen();
    } catch { setMsg("Touche F11 pour changer de mode."); }
  }
  function fermer() {
    window.close();
    window.setTimeout(() => setMsg("Tu peux fermer cet onglet."), 300);
  }
  async function arreter() {
    setMsg("Arrêt en cours…");
    // Le serveur se coupe pendant la réponse : sans réponse au bout de 6 s (ou réponse perdue), l'arrêt est fait.
    const r = await Promise.race([
      arreterServeurLocal().catch(() => ({ ok: true, error: undefined })),
      new Promise<{ ok: boolean; error?: string }>((fin) => window.setTimeout(() => fin({ ok: true }), 6000)),
    ]);
    if (!r?.ok) { setMsg(r?.error ?? "Arrêt impossible."); return; }
    window.close();
    window.setTimeout(() => setMsg("Le logiciel est arrêté. Cette fenêtre peut être fermée."), 300);
  }
  return (
    <>
      <span className={`fen-cmds${compact ? " fen-compact" : ""}`}>
        <button type="button" className="fen-btn" onClick={basculer} title={plein ? "Quitter le plein écran (pour réduire la fenêtre)" : "Plein écran"} aria-label={plein ? "Fenêtré" : "Plein écran"}>
          {plein ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
        <button type="button" className="fen-btn fen-x" onClick={() => { setMsg(""); setQuitter(true); }} title="Quitter" aria-label="Quitter"><X size={18} /></button>
      </span>
      {quitter && (
        <div className="modal-bg" onClick={(e) => e.target === e.currentTarget && setQuitter(false)}>
          <div className="modal fen-quitter" role="dialog" aria-modal="true" aria-label="Quitter">
            <div className="modal-head"><h2>Quitter le logiciel ?</h2><button className="icon-btn" onClick={() => setQuitter(false)} aria-label="Annuler"><X size={20} /></button></div>
            <div className="fen-choix">
              <button type="button" className="btn btn-primary" onClick={fermer}><X size={16} /> Fermer la fenêtre</button>
              {arret && <button type="button" className="btn btn-danger" onClick={arreter}><Power size={16} /> Quitter et arrêter le serveur</button>}
              <button type="button" className="btn" onClick={() => setQuitter(false)}>Annuler</button>
            </div>
            {msg && <p className="muted fen-msg">{msg}</p>}
          </div>
        </div>
      )}
      {!quitter && msg && <span className="fen-toast" onClick={() => setMsg("")}>{msg}</span>}
    </>
  );
}
