"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { login } from "../actions";

export default function LoginPage() {
  const [state, action, pending] = useActionState(login, undefined);
  // ?suite=/app/caisse : page ouverte après connexion (raccourci « Caisse » de l'installation Windows).
  const [suite, setSuite] = useState("");
  useEffect(() => setSuite(new URLSearchParams(window.location.search).get("suite") ?? ""), []);
  return (
    <div className="center-page">
      <form action={action} className="card auth-card" style={{ maxWidth: 400 }}>
        <h1>Connexion</h1>
        {state?.error && <p className="error">{state.error}</p>}
        <input type="hidden" name="suite" value={suite} />
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoFocus />
        </div>
        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input id="password" name="password" type="password" required />
        </div>
        <div className="row">
          <button className="btn btn-primary" disabled={pending}>
            {pending ? "Connexion…" : "Se connecter"}
          </button>
          <span className="spacer" />
          <Link href="/inscription">Créer un espace</Link>
        </div>
      </form>
    </div>
  );
}
