/** Temps de service (Mobilité, restauration) : 1 entrée, 2 plat, 3 dessert, 4 suite. Sans temps = avec la commande. */
export const TEMPS_NOMS = ["", "Entrée", "Plat", "Dessert", "Temps 4"];
export const nomTemps = (t: number) => TEMPS_NOMS[t] ?? `Temps ${t}`;
/** Temps par défaut d'un article, lu dans son attribut « Temps de service » (undefined = avec la commande). */
export function tempsDefaut(attr: unknown): number | undefined {
  const i = TEMPS_NOMS.indexOf(String(attr ?? ""));
  return i >= 1 ? i : undefined;
}
/** Temps d'un groupe de formule pour une ligne : le choix du serveur (tg) l'emporte sur la fiche. */
export const tempsGroupe = (g: { nom: string; temps?: number }, tg?: Record<string, number>) => tg?.[g.nom] ?? g.temps;
export const suivant = (t?: number) => (!t ? 1 : t >= 4 ? undefined : t + 1);
