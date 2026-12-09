"use client";

import { useEffect, useRef } from "react";

const cle = () => `zone-h:${window.location.pathname}${new URLSearchParams(window.location.search).get("type") ?? ""}`;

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
      // GYL : « s'ajuster en bas aussi » : la grille prend toute la hauteur libre, le pied reste au bas de l'écran.
      el.style.maxHeight = "none";
      const top = el.getBoundingClientRect().top + window.scrollY;
      let h = Math.max(min, window.innerHeight - top - reserve);
      el.style.height = `${h}px`;
      // Ce qui suit la grille (totaux, boutons) : on ajuste au pixel près pour que le bas de la pièce touche le bas de la fenêtre.
      const main = el.closest("main");
      const bloc = el.closest("form") ?? el.closest(".card") ?? el.parentElement;
      if (main && bloc) {
        const pad = parseFloat(getComputedStyle(main).paddingBottom) || 0;
        const ecart = bloc.getBoundingClientRect().bottom + window.scrollY + pad - window.innerHeight;
        if (Math.abs(ecart) > 1) { h = Math.max(min, h - ecart - 1); el.style.height = `${h}px`; }
      }
      const reste = document.documentElement.scrollHeight - window.innerHeight;
      if (reste > 0) { h = Math.max(min, h - reste - 1); el.style.height = `${h}px`; }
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
    // Poignée visible sous la grille (GYL : « je ne peux plus ajuster la grille comme avant ») :
    // on tire la barre vers le bas ou le haut ; double-clic = ajustement automatique.
    const poignee = document.createElement("div");
    poignee.className = "grille-poignee";
    poignee.title = "Tirer pour agrandir ou réduire la grille (double-clic : taille automatique)";
    el.insertAdjacentElement("afterend", poignee);
    const tirer = (e: PointerEvent) => {
      e.preventDefault();
      const y0 = e.clientY, h0 = el.offsetHeight;
      el.style.maxHeight = "none"; el.style.height = `${h0}px`;
      poignee.classList.add("actif");
      const move = (ev: PointerEvent) => { el.style.height = `${Math.max(120, h0 + ev.clientY - y0)}px`; };
      const fin = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", fin);
        poignee.classList.remove("actif");
        try { localStorage.setItem(cle(), String(el.offsetHeight)); } catch {}
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", fin);
    };
    const poigneeDbl = () => { try { localStorage.removeItem(cle()); } catch {} ajuster(); };
    poignee.addEventListener("pointerdown", tirer);
    poignee.addEventListener("dblclick", poigneeDbl);
    const finCols = colonnesAjustables(el);
    ajuster();
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    el.addEventListener("dblclick", dbl);
    window.addEventListener("resize", ajuster);
    const t = setTimeout(ajuster, 300);
    // En-tête qui passe sur deux lignes, fenêtre redimensionnée… : on réajuste quand la zone au-dessus change de taille.
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { if (!memo()) ajuster(); }); });
    const form = el.closest("form") ?? el.parentElement;
    if (form) for (const c of Array.from(form.children)) if (c !== el && !c.contains(el)) ro.observe(c);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("dblclick", dbl);
      window.removeEventListener("resize", ajuster);
      clearTimeout(t);
      ro.disconnect();
      cancelAnimationFrame(raf);
      poignee.remove();
      finCols();
    };
  }, [reserve, min]);
  return ref;
}

/**
 * Largeur des colonnes ajustable : on tire le bord droit d'un titre de colonne ; largeurs retenues par écran.
 * Double-clic sur un bord : largeurs d'origine.
 */
function colonnesAjustables(zone: HTMLElement): () => void {
  const table = zone.querySelector("table");
  const ths = table ? Array.from(table.querySelectorAll<HTMLTableCellElement>("thead tr:first-child > th")) : [];
  if (!table || ths.length < 2) return () => {};
  const cle = `zone-cols:${window.location.pathname}${window.location.search.includes("type=") ? new URLSearchParams(window.location.search).get("type") : ""}:${ths.length}`;
  const appliquer = (w: number[]) => {
    ths.forEach((th, i) => { th.style.width = `${w[i]}px`; th.style.minWidth = `${w[i]}px`; th.style.maxWidth = `${w[i]}px`; });
    table.style.tableLayout = "fixed";
    table.style.width = `${w.reduce((a, b) => a + b, 0)}px`;
    table.style.minWidth = "100%";
  };
  const effacer = () => {
    ths.forEach((th) => { th.style.width = ""; th.style.minWidth = ""; th.style.maxWidth = ""; });
    table.style.tableLayout = ""; table.style.width = ""; table.style.minWidth = "";
  };
  try { const m = JSON.parse(localStorage.getItem(cle) || "null"); if (Array.isArray(m) && m.length === ths.length) appliquer(m); } catch {}
  const bords: HTMLElement[] = [];
  ths.forEach((th, i) => {
    if (i === ths.length - 1) return;
    const b = document.createElement("span");
    b.className = "col-bord";
    b.title = "Tirer pour ajuster la largeur (double-clic : largeurs d'origine)";
    b.addEventListener("pointerdown", (e) => {
      e.preventDefault(); e.stopPropagation();
      const w = ths.map((t) => t.getBoundingClientRect().width);
      appliquer(w);
      const x0 = e.clientX, w0 = w[i];
      const move = (ev: PointerEvent) => { w[i] = Math.max(24, w0 + ev.clientX - x0); appliquer(w); };
      const fin = () => {
        window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", fin);
        try { localStorage.setItem(cle, JSON.stringify(w.map(Math.round))); } catch {}
      };
      window.addEventListener("pointermove", move); window.addEventListener("pointerup", fin);
    });
    b.addEventListener("dblclick", (e) => { e.stopPropagation(); try { localStorage.removeItem(cle); } catch {} effacer(); });
    th.appendChild(b);
    bords.push(b);
  });
  return () => bords.forEach((b) => b.remove());
}
