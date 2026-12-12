"use client";

import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

type Actions = { inserer?: (index: number, apres: boolean) => void; supprimer: (index: number) => void; dupliquer?: (index: number) => void };

/**
 * Menu du clic droit sur une ligne d'une grille de saisie (GYL 12 déc.) : insérer au-dessus / en dessous, dupliquer, supprimer.
 * `actif` = false pour une pièce en lecture seule : le menu du navigateur reste alors disponible.
 */
export function useMenuLigne(actif: boolean, a: Actions) {
  const [m, setM] = useState<{ x: number; y: number; i: number } | null>(null);
  useEffect(() => {
    if (!m) return;
    const fermer = () => setM(null);
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") setM(null); };
    window.addEventListener("click", fermer); window.addEventListener("scroll", fermer, true); window.addEventListener("resize", fermer); window.addEventListener("keydown", touche);
    return () => { window.removeEventListener("click", fermer); window.removeEventListener("scroll", fermer, true); window.removeEventListener("resize", fermer); window.removeEventListener("keydown", touche); };
  }, [m]);
  const ouvrir = (e: MouseEvent, i: number) => {
    if (!actif) return;
    e.preventDefault();
    setM({ x: Math.min(e.clientX, window.innerWidth - 230), y: Math.min(e.clientY, window.innerHeight - 150), i });
  };
  const item = (label: string, f: () => void, danger?: boolean) => (
    <button type="button" role="menuitem" className={`menu-ligne-item${danger ? " danger" : ""}`} onClick={() => { f(); setM(null); }}>{label}</button>
  );
  const menu: ReactNode = m && typeof document !== "undefined"
    ? createPortal(
        <div className="menu-ligne" role="menu" style={{ left: m.x, top: m.y }} onContextMenu={(e) => e.preventDefault()}>
          {a.inserer && item("Insérer une ligne au-dessus", () => a.inserer!(m.i, false))}
          {a.inserer && item("Insérer une ligne en dessous", () => a.inserer!(m.i, true))}
          {a.dupliquer && item("Dupliquer la ligne", () => a.dupliquer!(m.i))}
          {item("Supprimer la ligne", () => a.supprimer(m.i), true)}
        </div>,
        document.body,
      )
    : null;
  return { ouvrir, menu };
}
