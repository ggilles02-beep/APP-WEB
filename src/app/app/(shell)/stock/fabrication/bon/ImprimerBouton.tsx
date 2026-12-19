"use client";
export function ImprimerBouton() {
  return <button type="button" className="btn btn-primary hors-fenetre" onClick={() => window.print()}>Imprimer</button>;
}
