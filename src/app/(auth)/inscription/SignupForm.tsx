"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signup } from "../actions";
import { METIERS } from "@/lib/metiers";
import { Icon } from "@/components/Icon";
import { FourmiEuro } from "@/components/FourmiEuro";
import { MarqueCaisse } from "@/components/MarqueCaisse";

export function SignupForm({ initialMetier }: { initialMetier: string }) {
  const [state, action, pending] = useActionState(signup, undefined);
  const [metier, setMetier] = useState(METIERS[initialMetier] ? initialMetier : "detail");
  return (
    <div className="vit vit-auth">
      <FourmiEuro className="fond-fourmi" />
      <MarqueCaisse />
      <form action={action} className="card auth-card">
        <h1>Créer mon espace</h1>
        {state?.error && <p className="error">{state.error}</p>}

        <label>Quel est votre métier ?</label>
        <div className="metier-grid">
          {Object.entries(METIERS).map(([key, m]) => (
            <label key={key} className="metier-option">
              <input type="radio" name="metier" value={key} checked={metier === key} onChange={() => setMetier(key)} />
              <span>
                <span className="vit-ico" aria-hidden><Icon name={`m-${key}`} size={26} /></span>
                <b>{m.label}</b>
                <small>{m.description}</small>
              </span>
            </label>
          ))}
        </div>
        <p className="hint" style={{ marginTop: ".3rem" }}>L&apos;activité précise et les modules se règlent ensuite dans Paramètres &gt; Activité et modules.</p>

        <div className="field">
          <label htmlFor="shopName">Nom du commerce</label>
          <input id="shopName" name="shopName" required placeholder="Ex. : Boutique Lumière" />
        </div>
        <div className="grid2">
          <div className="field">
            <label htmlFor="name">Votre nom</label>
            <input id="name" name="name" required />
          </div>
          <div className="field">
            <label htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" required />
          </div>
        </div>
        <div className="field">
          <label htmlFor="password">Mot de passe (10 caractères minimum)</label>
          <input id="password" name="password" type="password" required minLength={10} />
        </div>
        <label className="row" style={{ fontWeight: 400 }}>
          <input type="checkbox" name="demo" defaultChecked /> Ajouter des articles d&apos;exemple pour tester
        </label>
        <div className="row" style={{ marginTop: "1rem" }}>
          <button className="btn btn-primary" disabled={pending}>
            {pending ? "Création…" : "Créer mon espace"}
          </button>
          <span className="spacer" />
          <Link href="/connexion">J&apos;ai déjà un compte</Link>
        </div>
      </form>
    </div>
  );
}
