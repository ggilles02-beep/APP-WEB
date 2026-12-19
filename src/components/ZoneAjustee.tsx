"use client";

import { useHauteurDispo } from "@/components/useHauteur";

/** Liste qui défile dans une zone ajustée à la hauteur de l'écran (même réglage que les grilles de saisie). */
export function ZoneAjustee({ children, reserve = 40, className }: { children: React.ReactNode; reserve?: number; className?: string }) {
  const ref = useHauteurDispo<HTMLDivElement>(reserve, 160);
  return <div className={`grille-scroll${className ? ` ${className}` : ""}`} ref={ref}>{children}</div>;
}
