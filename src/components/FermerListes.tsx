"use client";

import { useEffect } from "react";

/**
 * Listes déroulantes à cases (critères, établissements) : un clic ou une touche hors de la liste la ferme, Échap aussi,
 * et une seule reste ouverte à la fois. La sélection n'est jamais touchée : elle vit dans les composants (GYL 15 déc.).
 */
const OUVERTES = "details.choix-etab[open]";
export function FermerListes() {
  useEffect(() => {
    const fermer = (sauf?: Element | null) => document.querySelectorAll<HTMLDetailsElement>(OUVERTES).forEach((d) => { if (d !== sauf) d.open = false; });
    const dehors = (e: Event) => {
      const t = e.target as Element | null;
      fermer(t?.closest?.("details.choix-etab"));
    };
    const clavier = (e: KeyboardEvent) => { if (e.key === "Escape") fermer(); };
    // Ouvrir une liste referme les autres (le résumé bascule après ce clic).
    const ouvre = (e: Event) => {
      const s = (e.target as Element | null)?.closest?.("details.choix-etab > summary");
      if (s) fermer(s.parentElement);
    };
    document.addEventListener("pointerdown", dehors, true);
    document.addEventListener("click", ouvre, true);
    document.addEventListener("keydown", clavier);
    return () => { document.removeEventListener("pointerdown", dehors, true); document.removeEventListener("click", ouvre, true); document.removeEventListener("keydown", clavier); };
  }, []);
  return null;
}
