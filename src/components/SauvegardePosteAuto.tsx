"use client";
import { useEffect } from "react";
import { ecrireSurPoste } from "@/lib/sauvegarde-poste";

/** Sauvegarde automatique sur le dossier du poste (disque externe) tant que l'application est ouverte, si l'autorisation est déjà donnée. */
export function SauvegardePosteAuto({ heures, conserver }: { heures: number; conserver: number }) {
  useEffect(() => {
    const passer = () => {
      const der = Number(localStorage.getItem("sauvegarde-poste") || 0);
      if (Date.now() - der < heures * 3600e3) return;
      ecrireSurPoste(conserver, true).catch(() => { /* pas de dossier ou pas d'autorisation : rien */ });
    };
    const t = setTimeout(passer, 20_000);
    const i = setInterval(passer, 10 * 60_000);
    return () => { clearTimeout(t); clearInterval(i); };
  }, [heures, conserver]);
  return null;
}
