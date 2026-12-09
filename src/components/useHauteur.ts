"use client";

import { useEffect, useRef } from "react";

const cle = () => `zone-h:${window.location.pathname}`;

/**
 * Hauteur de la grille de saisie ajustée à l'écran (GYL : « serrer les fenêtres de saisie, obligé de scroller ») :
 * la grille défile en interne et la page tient dans la fenêtre, barre d'enregistrement comprise.
 * GYL : « permettre d'ajuster les fenêtres » : la grille s'agrandit ou se réduit en tirant son coin bas droit ;
 * la hauteur choisie est retenue par écran (double-clic sur le coin : retour à l'ajustement automatique).
 */
export function useHauteurDispo<T extends HTMLElement>(reserve = 72, min = 180) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const memo = () => { try { return Number(localStorage.getItem(cle())) || 0; } catch { return 0; } };
    const ajuster = () => {
      if (window.innerWidth < 760) { el.style.maxHeight = ""; el.style.height = ""; return; }
      const h0 = memo();
      if (h0) { el.style.maxHeight = "none"; el.style.height = `${Math.max(120, h0)}px`; return; }
      el.style.height = "";
      const top = el.getBoundingClientRect().top + window.scrollY;
      let h = Math.max(min, window.innerHeight - top - reserve);
      el.style.maxHeight = `${h}px`;
      // Ce qui suit la grille (totaux, boutons) : on retire le débordement restant de la page.
      const deborde = document.documentElement.scrollHeight - window.innerHeight;
      if (deborde > 0) { h = Math.max(min, h - deborde - 4); el.style.maxHeight = `${h}px`; }
    };
    const dansCoin = (e: PointerEvent | MouseEvent) => {
      const r = el.getBoundingClientRect();
      return e.clientX > r.right - 22 && e.clientY > r.bottom - 22;
    };
    let avant = 0;
    const down = (e: PointerEvent) => {
      if (!dansCoin(e)) return;
      avant = el.offsetHeight;
      // On libère le plafond automatique pour que la grille puisse grandir.
      el.style.height = `${avant}px`;
      el.style.maxHeight = "none";
    };
    const up = () => {
      if (!avant) return;
      const h = el.offsetHeight;
      if (Math.abs(h - avant) > 3) { try { localStorage.setItem(cle(), String(h)); } catch {} }
      else if (!memo()) ajuster();
      avant = 0;
    };
    const dbl = (e: MouseEvent) => {
      if (!dansCoin(e)) return;
      try { localStorage.removeItem(cle()); } catch {}
      ajuster();
    };
    ajuster();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    el.addEventListener("dblclick", dbl);
    window.addEventListener("resize", ajuster);
    const t = setTimeout(ajuster, 300);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("dblclick", dbl);
      window.removeEventListener("resize", ajuster);
      clearTimeout(t);
    };
  }, [reserve, min]);
  return ref;
}
