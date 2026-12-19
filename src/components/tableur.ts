import type { KeyboardEvent } from "react";

/**
 * Déplacement façon tableur dans une grille de saisie (GYL : « mes grilles de saisie doivent ressembler à ça ») :
 * Entrée passe à la cellule suivante (puis au code article de la ligne d'après), flèches haut/bas changent de ligne
 * dans la même colonne. La cellule article gère elle-même ses touches (liste de recherche).
 */
export function navTableur(e: KeyboardEvent<HTMLElement>) {
  const t = e.target as HTMLElement;
  if (!(t instanceof HTMLInputElement) || t.type === "hidden" || t.closest(".art-cell")) return;
  const tr = t.closest("tr");
  if (!tr) return;
  const champs = (r: Element | null) => (r ? [...r.querySelectorAll<HTMLInputElement>("input:not([type=hidden]):not([readonly]):not([disabled])")] : []);
  const aller = (el?: HTMLInputElement) => { if (el) { el.focus(); el.select(); } };
  if (e.key === "Enter") {
    e.preventDefault();
    const c = champs(tr); const i = c.indexOf(t);
    if (i >= 0 && i < c.length - 1) aller(c[i + 1]);
    else aller(champs(tr.nextElementSibling)[0]);
  } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    const td = t.closest("td"); if (!td) return;
    const col = [...tr.children].indexOf(td);
    const autre = e.key === "ArrowDown" ? tr.nextElementSibling : tr.previousElementSibling;
    const cible = autre?.children[col]?.querySelector<HTMLInputElement>("input:not([type=hidden])");
    if (cible) { e.preventDefault(); aller(cible); }
  }
}
