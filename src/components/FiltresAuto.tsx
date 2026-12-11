"use client";
// Filtrage à application immédiate, partout (GYL 11 déc.) : dans tout formulaire de critères (GET), choisir dans une liste,
// cocher une case ou un bouton radio applique le filtre tout de suite ; une date s'applique après une courte pause.
// Les champs de saisie libre (recherche, n° de ticket…) gardent le bouton « Afficher » (ou Entrée).
// Sont exclus : formulaires de saisie (action serveur, reprise de lignes) et ceux marqués data-sans-auto.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

const CRITERES = ".filtres,.ach-filtres,.rv-filtres,.an-form,.soc-filter,.inv-criteres,[data-filtres],form[method='get' i]";
const EXCLUS = ".reprise-source,[data-sans-auto]";

const estFiltre = (f: HTMLFormElement) => f.matches(CRITERES) && !f.matches(EXCLUS) && !f.hasAttribute("action") && !f.querySelector("input[name^='$ACTION']");

export function FiltresAuto() {
  const router = useRouter();
  useEffect(() => {
    const minuteurs = new WeakMap<HTMLFormElement, ReturnType<typeof setTimeout>>();
    const appliquer = (f: HTMLFormElement) => {
      const q = new URLSearchParams();
      const champs = new Set<string>();
      for (const [k, v] of new FormData(f).entries()) if (typeof v === "string") { q.append(k, v); champs.add(k); }
      // Les paramètres de l'adresse qui ne sont pas des champs du formulaire (vue, mode, adapter…) sont conservés, sauf la pagination.
      for (const [k, v] of new URLSearchParams(location.search).entries()) if (!champs.has(k) && !["page", "p", "ok", "err"].includes(k) && !f.elements.namedItem(k)) q.append(k, v);
      router.push(`${location.pathname}?${q.toString()}`, { scroll: false });
    };
    const surChangement = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLSelectElement || t instanceof HTMLInputElement)) return;
      const f = t.closest("form");
      if (!f || !estFiltre(f)) return;
      let delai = 80;
      if (t instanceof HTMLInputElement) {
        if (["date", "month", "week", "datetime-local"].includes(t.type)) delai = 900;
        else if (t.type === "checkbox") delai = 600;
        else if (t.type !== "radio") return; // texte : géré par la frappe
      }
      const m = minuteurs.get(f);
      if (m) clearTimeout(m);
      minuteurs.set(f, setTimeout(() => appliquer(f), delai));
    };
    // Frappe de texte libre : application après une courte pause ; Entrée applique tout de suite.
    const surFrappe = (e: Event) => {
      const t = e.target;
      if (!(t instanceof HTMLInputElement) || !["text", "search", "number", "email", "tel"].includes(t.type)) return;
      const f = t.closest("form");
      if (!f || !estFiltre(f)) return;
      const m = minuteurs.get(f);
      if (m) clearTimeout(m);
      minuteurs.set(f, setTimeout(() => appliquer(f), 600));
    };
    const surSoumission = (e: Event) => {
      const f = e.target;
      if (!(f instanceof HTMLFormElement) || !estFiltre(f)) return;
      e.preventDefault();
      const m = minuteurs.get(f);
      if (m) clearTimeout(m);
      appliquer(f);
    };
    document.addEventListener("change", surChangement);
    document.addEventListener("input", surFrappe);
    document.addEventListener("submit", surSoumission, true);
    return () => { document.removeEventListener("change", surChangement); document.removeEventListener("input", surFrappe); document.removeEventListener("submit", surSoumission, true); };
  }, [router]);
  return null;
}
