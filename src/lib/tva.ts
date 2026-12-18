import type { TenantSettings } from "./metiers";

/** Taux proposés en cases à cocher (centièmes de % : 2000 = 20 %) : métropole et départements d'outre-mer. */
export const TAUX_STANDARD = [2000, 1000, 850, 550, 210, 105, 0];

/** Taux affichés en cases : les taux standard plus ceux déjà enregistrés hors liste. */
export function tauxProposes(s: TenantSettings): number[] {
  return [...new Set([...TAUX_STANDARD, ...s.vatRates])].sort((a, b) => b - a);
}

/** TVA du dossier : appliquée à toute la base sauf article qui porte son propre taux (profile.tvaPropre). */
export function tvaDossier(s: TenantSettings): number {
  const v = s.vatDefault;
  if (typeof v === "number" && s.vatRates.includes(v)) return v;
  return s.vatRates[0] ?? 2000;
}
