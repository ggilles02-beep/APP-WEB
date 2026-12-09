"use client";

import { useEffect, useRef } from "react";

/**
 * Hauteur de la grille de saisie ajustée à l'écran (GYL : « serrer les fenêtres de saisie, obligé de scroller ») :
 * la grille défile en interne et la page tient dans la fenêtre, barre d'enregistrement comprise.
 */
export function useHauteurDispo<T extends HTMLElement>(reserve = 72, min = 180) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ajuster = () => {
      if (window.innerWidth < 760) { el.style.maxHeight = ""; return; }
      const top = el.getBoundingClientRect().top + window.scrollY;
      let h = Math.max(min, window.innerHeight - top - reserve);
      el.style.maxHeight = `${h}px`;
      // Ce qui suit la grille (totaux, boutons) : on retire le débordement restant de la page.
      const deborde = document.documentElement.scrollHeight - window.innerHeight;
      if (deborde > 0) { h = Math.max(min, h - deborde - 4); el.style.maxHeight = `${h}px`; }
    };
    ajuster();
    window.addEventListener("resize", ajuster);
    const t = setTimeout(ajuster, 300);
    return () => { window.removeEventListener("resize", ajuster); clearTimeout(t); };
  }, [reserve, min]);
  return ref;
}
