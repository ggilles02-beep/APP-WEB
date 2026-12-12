// Affichage des listes de stock : tous les articles, génériques seulement (stock cumulé de leurs articles dimensionnés) ou dimensionnés seulement.
export const AFFICHAGES = [
  { v: "tous", label: "Tous" },
  { v: "generiques", label: "Génériques seulement" },
  { v: "dimensionnes", label: "Dimensionnés seulement" },
] as const;
export type Affichage = (typeof AFFICHAGES)[number]["v"];
export const estAffichage = (v: unknown): v is Affichage => AFFICHAGES.some((a) => a.v === v);

/**
 * Regroupe les lignes d'articles dimensionnés sous leur générique (une ligne par générique, quantités et valeurs cumulées).
 * `parentDe` donne le générique d'un article (undefined pour un article simple, qui reste tel quel) ; `fusion` construit la ligne cumulée.
 */
export function regrouperParGenerique<T extends { id: string }>(lignes: T[], parentDe: (id: string) => string | undefined, fusion: (parentId: string, enfants: T[]) => T): T[] {
  const groupes = new Map<string, T[]>();
  const out: (T | string)[] = [];
  for (const l of lignes) {
    const pid = parentDe(l.id);
    if (!pid) { out.push(l); continue; }
    if (!groupes.has(pid)) { groupes.set(pid, []); out.push(pid); }
    groupes.get(pid)!.push(l);
  }
  return out.map((x) => (typeof x === "string" ? fusion(x, groupes.get(x)!) : x));
}
