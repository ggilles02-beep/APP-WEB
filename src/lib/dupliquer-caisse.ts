import type { Caisse } from "@/lib/metiers";

/**
 * Duplication du paramétrage d'une caisse sur d'autres caisses (GYL 11 déc.).
 * Chaque caisse cible garde son code, son intitulé, son rang, sa disponibilité, son établissement et ses dépôts.
 */
export const PARTIES_CAISSE = [
  { k: "vente", label: "Vente (Généralités)" },
  { k: "preferences", label: "Préférences et ticket" },
  { k: "ecran", label: "Écran de caisse (touches et boutons)" },
  { k: "complements", label: "Compléments" },
  { k: "gestion", label: "Gestion" },
  { k: "remise", label: "Remise" },
  { k: "retours", label: "Retours" },
  { k: "journees", label: "Journées" },
  { k: "fin", label: "Fin de journée" },
  { k: "fonds", label: "Fonds de caisse" },
  { k: "peripheriques", label: "Périphériques" },
] as const;
export type PartieCaisse = (typeof PARTIES_CAISSE)[number]["k"];
export const estPartie = (k: string): k is PartieCaisse => PARTIES_CAISSE.some((p) => p.k === k);

const copie = <T,>(v: T): T => (v === undefined ? v : structuredClone(v));

/** Copie les parties choisies de la caisse source sur la caisse cible (modifiée sur place). */
export function dupliquerParties(src: Caisse, cible: Caisse, parties: PartieCaisse[]) {
  for (const p of parties) {
    if (p === "vente") cible.sale = copie(src.sale);
    else if (p === "preferences") cible.prefs = { ...copie(src.prefs), ownLayout: cible.prefs.ownLayout };
    else if (p === "ecran") {
      cible.prefs = { ...cible.prefs, ownLayout: src.prefs.ownLayout };
      if (src.prefs.ownLayout && src.layout) cible.layout = copie(src.layout);
      else delete cible.layout;
    } else if (p === "fonds") cible.fund = copie(src.fund);
    else if (p === "peripheriques") cible.peripheriques = copie(src.peripheriques);
    else {
      const o = src.options?.[p];
      cible.options = { ...(cible.options ?? {}) };
      if (o) (cible.options as Record<string, unknown>)[p] = copie(o);
      else delete (cible.options as Record<string, unknown>)[p];
    }
  }
}
