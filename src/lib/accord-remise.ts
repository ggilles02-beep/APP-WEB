import { reglage } from "./reglages-caisse";
import type { CaissePrefs } from "./metiers";

/** Paliers de remise de la fiche caisse (onglet Remise, « % maximum autorisés »). Le palier 1 à 100 % = pas de palier. */
export function paliers(prefs: Pick<CaissePrefs, "reglages"> | undefined | null) {
  const s1 = Number(reglage(prefs, "seuil1"));
  const s2 = Number(reglage(prefs, "seuil2"));
  const s3 = Number(reglage(prefs, "seuil3"));
  return { s1, s2, s3, actif: s1 < 100 };
}

export type Exigence = { niveau: "libre" | "responsable" | "gerant" | "refus"; max: number };

/**
 * Ce qu'il faut pour accorder une remise de `d` sur une base `base` (mêmes unités) :
 * - `libre` : le vendeur la fait seul (dans sa limite de profil, du plafond de la caisse et du seuil 1) ;
 * - `responsable` : jusqu'au seuil 2, l'accord d'une personne dont la limite de profil couvre cette remise ;
 * - `gerant` : jusqu'au seuil 3, l'accord d'un gérant ;
 * - `refus` : au-delà.
 * `libre` = limite du vendeur (profil et plafond de caisse), en %.
 */
export function exigence(prefs: Pick<CaissePrefs, "reglages"> | undefined | null, libre: number, d: number, base: number): Exigence {
  const p = paliers(prefs);
  const dansLimite = (m: number) => m >= 100 || d * 100 <= base * m + 1;
  const m1 = p.actif ? Math.min(libre, p.s1) : libre;
  if (dansLimite(m1)) return { niveau: "libre", max: m1 };
  if (!p.actif) return { niveau: "refus", max: libre };
  if (p.s2 > 0 && dansLimite(p.s2)) return { niveau: "responsable", max: p.s2 };
  if (p.s3 > 0 && dansLimite(p.s3)) return { niveau: "gerant", max: p.s3 };
  return { niveau: "refus", max: Math.max(m1, p.s2, p.s3) };
}
