"use client";

import Link from "next/link";
import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { login } from "../actions";
import { FourmiEuro } from "@/components/FourmiEuro";
import { MarqueCaisse } from "@/components/MarqueCaisse";

function Formulaire() {
  const suite = useSearchParams().get("suite") ?? "";
  const [state, action, pending] = useActionState(login, undefined);
  return (
    <div className="vit vit-auth">
      <FourmiEuro className="vit-fond" />
      <MarqueCaisse />
      <form action={action} className="card auth-card" style={{ maxWidth: 400 }}>
        <h1>Connexion</h1>
        <input type="hidden" name="suite" value={suite} />
        {state?.error && <p className="error">{state.error}</p>}
        <div className="field">
          <label htmlFor="email">E-mail</label>
          <input id="email" name="email" type="email" required autoFocus />
        </div>
        <div className="field">
          <label htmlFor="password">Mot de passe</label>
          <input id="password" name="password" type="password" required />
        </div>
        <div className="field">
          <label htmlFor="code">Code de vérification <span className="muted">(si la double authentification est activée)</span></label>
          <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} />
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

export default function LoginPage() {
  return <Suspense><Formulaire /></Suspense>;
}
