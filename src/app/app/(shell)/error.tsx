"use client";

import { useEffect } from "react";

/** Une page qui plante n'emporte plus tout l'écran : le menu reste, avec un message et la référence de l'erreur (GYL 10 déc.). */
export default function Erreur({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div className="card error" role="alert" style={{ maxWidth: 720 }}>
      <b>Cette page n&apos;a pas pu s&apos;afficher.</b>
      <p style={{ margin: ".3rem 0" }}>Le reste de l&apos;application fonctionne. Réessaie ; si le problème revient, envoie cette référence : <code>{error.digest ?? (error.message || "inconnue").slice(0, 120)}</code></p>
      <div className="row" style={{ gap: ".5rem" }}>
        <button className="btn btn-sm btn-primary" onClick={() => reset()}>Réessayer</button>
        <button className="btn btn-sm" onClick={() => history.back()}>Revenir</button>
      </div>
    </div>
  );
}
