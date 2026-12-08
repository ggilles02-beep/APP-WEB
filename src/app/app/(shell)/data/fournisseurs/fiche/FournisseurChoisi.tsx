"use client";
import { useEffect } from "react";

/** Fiche ouverte depuis la fiche article : prévient la fenêtre parente du fournisseur créé, pour le choisir. */
export function FournisseurChoisi({ name }: { name: string }) {
  useEffect(() => { window.parent?.postMessage({ type: "fournisseur-choisi", name }, window.location.origin); }, [name]);
  return null;
}
