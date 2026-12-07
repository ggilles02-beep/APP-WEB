"use client";

import Link from "next/link";
import { useActionState } from "react";
import { signup } from "../actions";
import { METIERS } from "@/lib/metiers";

export default function SignupPage() {
  const [state, action, pending] = useActionState(signup, undefined);
  return (
    <div className="center-page">
      <form action={action} className="card auth-card">
        <h1>Créer mon espace</h1>
        {state?.error && <p className="error">{state.error}</p>}

        <label>Quel est votre métier ?</label>
        <div className="metier-grid">
          {Object.entries(METIERS).map(([key, m], i) => (
            <label key={key} className="metier-option">
              <input type="radio" name="metier" value={key} defaultChecked={i === 0} />
              <span>
                <div className="icon">{m.icon}</div>
                <b>{m.label}</b>
                <small>{m.description}</small>
              </span>
            </label>
          ))}
        </div>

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
          <label htmlFor="password">Mot de passe (8 caractères minimum)</label>
          <input id="password" name="password" type="password" required minLength={8} />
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
