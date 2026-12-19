"use client";

import { useCallback, useEffect, useState } from "react";

/** Hauteur d'une ligne de ticket (--tkh 30 px + bordure). */
const LIGNE = 31;
/** Hauteur mini du bas du ticket avec le pavé numérique affiché (actions, touches lisibles, paiements, Encaisser). */
const PAVE_COMPLET = 340;
/** Hauteur mini du bas du ticket pavé replié (actions, client, paiements, Encaisser). */
const PAVE_REPLIE = 210;
/** Lignes de ticket toujours visibles, le reste défile. */
const LIGNES_MINI = 3;

/**
 * Zone ticket de la caisse avec un nombre de lignes choisi (GYL 11 déc.) : si l'écran n'a pas la place
 * pour ces lignes ET le pavé numérique lisible, le pavé se replie derrière « Pavé » ; s'il manque encore
 * de la place, ce sont les lignes du ticket qui défilent, jamais les paiements ni le pavé.
 * Renvoie aussi le nombre de lignes que l'écran peut afficher sans défiler.
 */
export function usePaveReplie<T extends HTMLElement>(lignes: number) {
  const [el, setEl] = useState<T | null>(null);
  const ref = useCallback((n: T | null) => setEl(n), []);
  const [replie, setReplie] = useState(false);
  const [maxLignes, setMaxLignes] = useState<number | null>(null);
  useEffect(() => {
    if (!el || !lignes) { setReplie(false); setMaxLignes(null); return; }
    let etat = false;
    const calc = () => {
      if (window.innerWidth < 761) { etat = false; setReplie(false); setMaxLignes(null); return; }
      const pad = el.querySelector<HTMLElement>(":scope > .tk-pad");
      const cart = el.querySelector<HTMLElement>(":scope > .tk .pos-cart");
      if (!pad || !cart) return;
      let autres = 0;
      for (const c of Array.from(el.children) as HTMLElement[]) {
        if (c === pad || getComputedStyle(c).position === "absolute" || getComputedStyle(c).display === "none") continue;
        autres += c.offsetHeight;
      }
      autres -= cart.offsetHeight;
      const dispo = el.clientHeight - autres;
      // marge de 24 px pour ne pas osciller (les totaux sont plus fins pavé replié)
      const seuil = PAVE_COMPLET + (etat ? 24 : 0);
      etat = dispo - lignes * LIGNE < seuil;
      setReplie(etat);
      setMaxLignes(Math.max(LIGNES_MINI, Math.floor((dispo - PAVE_REPLIE) / LIGNE)));
    };
    calc();
    const ro = new ResizeObserver(() => calc());
    ro.observe(el);
    window.addEventListener("resize", calc);
    return () => { ro.disconnect(); window.removeEventListener("resize", calc); };
  }, [lignes, el]);
  return { ref, replie, maxLignes };
}
