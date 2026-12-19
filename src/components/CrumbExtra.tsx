"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/**
 * Précision ajoutée au fil d'Ariane du haut (GYL, 9 déc. : « précise ici que je suis par exemple sur une commande ») :
 * type de pièce en cours et, pour une pièce enregistrée, son numéro.
 */
export function CrumbExtra({ texte }: { texte: string }) {
  const [cible, setCible] = useState<HTMLElement | null>(null);
  useEffect(() => { setCible(document.getElementById("crumb-extra")); }, []);
  if (!cible || !texte) return null;
  return createPortal(<><span className="sep">/</span><b>{texte}</b></>, cible);
}
