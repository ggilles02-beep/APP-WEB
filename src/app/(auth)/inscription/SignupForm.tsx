"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { signup } from "../actions";
import { ACTIVITES, METIERS } from "@/lib/metiers";

export function SignupForm({ initialMetier, initialActivite }: { initialMetier: string; initialActivite: string }) {
  const [state, action, pending] = useActionState(signup, undefined);
  const [metier, setMetier] = useState(METIERS[initialMetier] ? initialMetier : "detail");
  const acts = ACTIVITES[metier] ?? [];
  const [activite, setActivite] = useState(acts.some((a) => a.key === initialActivite) ? initialActivite : acts[0]?.key ?? "");
  return (
    <div className="center-page">
      <form action={action} className="card auth-card">
        <h1>Créer mon espace</h1>
        {state?.error && <p className="error">{state.error}</p>}

        <label>Quel est votre métier ?</label>
        <div className="metier-grid">
          {Object.entries(METIERS).map(([key, m]) => (
            <label key={key} className="metier-option">
              <input type="radio" name="metier" value={key} checked={metier === key} onChange={() => { setMetier(key); setActivite(ACTIVITES[key]?.[0]?.key ?? ""); }} />
              <span>
                <div className="icon">{m.icon}</div>
                <b>{m.label}</b>
                <small>{m.description}</small>
              </span>
            </label>
          ))}
        </div>
        {acts.length > 0 && (
          <>
            <label>Votre activité</label>
            <div className="chips activite-chips" role="radiogroup" aria-label="Votre activité">
              {acts.map((a) => (
                <label key={a.key} className={`chip ${activite === a.key ? "on" : ""}`}>
                  <input type="radio" name="activite" value={a.key} checked={activite === a.key} onChange={() => setActivite(a.key)} />{a.label}
                </label>
              ))}
            </div>
            <p className="hint" style={{ marginTop: ".3rem" }}>{metier === "detail" ? (activite === "pret_a_porter" || activite === "chaussures" ? "Tailles, couleurs et pointures activées (articles génériques et dimensionnés)." : "Articles simples ; les dimensions s'activent plus tard si besoin.") : metier === "restauration" ? (activite === "snack" || activite === "boulangerie" ? "Vente au comptoir, sur place ou à emporter." : "Gestion des tables : plan de salle, ticket par table, addition.") : "Planning des rendez-vous par prestataire, encaissement en un clic."} Modifiable ensuite dans Paramètres.</p>
          </>
        )}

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
