"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ecrirePreference, lirePreference } from "@/app/app/preferences-actions";

/**
 * Ordre des colonnes d'une grille de saisie modifiable par glisser-déposer sur l'en-tête (GYL 10 déc.),
 * mémorisé par utilisateur et par écran (type de pièce compris). Les colonnes d'une grille sont fixes pendant l'affichage :
 * chaque ligne garde l'indice d'origine de ses cellules (data-i), les cellules sont seulement déplacées.
 */
export function useOrdreColonnes() {
  const ref = useRef<HTMLTableElement>(null);
  const [perso, setPerso] = useState(false);
  const ordre = useRef<string[] | null>(null);
  const cle = () => {
    if (typeof window === "undefined") return "";
    const u = new URL(window.location.href);
    return `${u.pathname}|${u.searchParams.get("type") ?? u.searchParams.get("nature") ?? ""}`;
  };

  const entetes = () => [...(ref.current?.tHead?.rows[0]?.cells ?? [])] as HTMLTableCellElement[];
  const marquer = (tr: HTMLTableRowElement) => { [...tr.cells].forEach((c, i) => { if (c.dataset.i === undefined) c.dataset.i = String(i); }); };
  const nom = (th: HTMLTableCellElement) => th.dataset.col || th.textContent?.trim() || `#${th.dataset.i}`;

  const appliquer = useCallback((tr: HTMLTableRowElement) => {
    marquer(tr);
    const ths = entetes();
    const voulu = ordre.current;
    const indices = ths.map((th) => Number(th.dataset.i ?? 0));
    let suite = [...indices].sort((a, b) => a - b);
    if (voulu) {
      const parNom = new Map(ths.map((th) => [nom(th), Number(th.dataset.i)]));
      const choisis = voulu.map((n) => parNom.get(n)).filter((x): x is number => x !== undefined);
      // Colonnes fixes en tête (indicateur, code article) et en fin (suppression) ; nouvelles colonnes à leur place d'origine.
      const fixesDebut = suite.filter((i) => ths.find((t) => Number(t.dataset.i) === i)?.classList.contains("tb-ind"));
      const fixesFin = suite.filter((i) => ths.find((t) => Number(t.dataset.i) === i)?.classList.contains("tb-del"));
      const milieu = [...choisis.filter((i) => !fixesDebut.includes(i) && !fixesFin.includes(i)), ...suite.filter((i) => !choisis.includes(i) && !fixesDebut.includes(i) && !fixesFin.includes(i))];
      suite = [...fixesDebut, ...milieu, ...fixesFin];
    }
    const cells = new Map([...tr.cells].map((c) => [Number(c.dataset.i), c]));
    for (const i of suite) { const c = cells.get(i); if (c) tr.appendChild(c); }
  }, []);

  const tout = useCallback(() => {
    const t = ref.current;
    if (!t) return;
    for (const tr of [...t.rows]) appliquer(tr);
  }, [appliquer]);

  useEffect(() => {
    const t = ref.current;
    if (!t) return;
    const head = t.tHead?.rows[0];
    if (head) marquer(head);
    for (const tr of [...t.tBodies[0]?.rows ?? []]) marquer(tr);
    let annule = false;
    lirePreference("colonnes_saisie").then((v) => {
      if (annule) return;
      const o = (v && typeof v === "object" ? (v as Record<string, string[]>)[cle()] : null) ?? null;
      if (Array.isArray(o) && o.length) { ordre.current = o; setPerso(true); tout(); }
    }).catch(() => {});
    // Nouvelles lignes ajoutées par la grille : même ordre de colonnes.
    const obs = new MutationObserver((ms) => { for (const m of ms) m.addedNodes.forEach((n) => { if (n instanceof HTMLTableRowElement && ordre.current) appliquer(n); }); });
    if (t.tBodies[0]) obs.observe(t.tBodies[0], { childList: true });
    // Glisser-déposer sur les en-têtes.
    let src: number | null = null;
    const ths = entetes().filter((th) => !th.classList.contains("tb-ind") && !th.classList.contains("tb-del"));
    const off: (() => void)[] = [];
    for (const th of ths) {
      th.draggable = true;
      th.classList.add("col-glisse");
      const start = (e: DragEvent) => { src = Number(th.dataset.i); e.dataTransfer?.setData("text/plain", String(src)); th.classList.add("col-src"); };
      const over = (e: DragEvent) => { if (src !== null) { e.preventDefault(); th.classList.add("col-cible"); } };
      const leave = () => th.classList.remove("col-cible");
      const end = () => { th.classList.remove("col-src"); ths.forEach((x) => x.classList.remove("col-cible")); };
      const drop = (e: DragEvent) => {
        e.preventDefault();
        const a = src; src = null; end();
        const b = Number(th.dataset.i);
        if (a === null || a === b) return;
        const vis = entetes().filter((x) => !x.classList.contains("tb-ind") && !x.classList.contains("tb-del"));
        const noms = vis.map(nom);
        const na = nom(vis.find((x) => Number(x.dataset.i) === a)!), nb = nom(th);
        const l = noms.filter((x) => x !== na);
        l.splice(l.indexOf(nb) + (noms.indexOf(na) < noms.indexOf(nb) ? 1 : 0), 0, na);
        ordre.current = l;
        setPerso(true);
        tout();
        lirePreference("colonnes_saisie").then((v) => ecrirePreference("colonnes_saisie", { ...(v && typeof v === "object" ? v : {}), [cle()]: l })).catch(() => {});
      };
      th.addEventListener("dragstart", start); th.addEventListener("dragover", over); th.addEventListener("dragleave", leave); th.addEventListener("drop", drop); th.addEventListener("dragend", end);
      off.push(() => { th.removeEventListener("dragstart", start); th.removeEventListener("dragover", over); th.removeEventListener("dragleave", leave); th.removeEventListener("drop", drop); th.removeEventListener("dragend", end); });
    }
    return () => { annule = true; obs.disconnect(); off.forEach((f) => f()); };
  }, [appliquer, tout]);

  /** Revient à l'ordre par défaut des colonnes (et l'oublie pour cet écran). */
  const retablir = useCallback(() => {
    ordre.current = null;
    setPerso(false);
    tout();
    lirePreference("colonnes_saisie").then((v) => {
      const o = { ...(v && typeof v === "object" ? (v as Record<string, string[]>) : {}) };
      delete o[cle()];
      return ecrirePreference("colonnes_saisie", o);
    }).catch(() => {});
  }, [tout]);

  return { ref, perso, retablir };
}
