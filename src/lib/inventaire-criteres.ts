import type { ArticleRow } from "./recherche";
import { hasDimCrit, matchDims, type DimCrit, type DimInfo } from "./dimcrit";

// Critères de sélection des articles d'un inventaire (GYL 11 déc.), communs à la création et aux éditions (GYL 12 déc.).
export const CRITERES = [
  ["category", "Catégorie"], ["rayon", "Rayon"], ["famille", "Famille"], ["sousFamille", "Sous-famille"], ["fournisseur", "Fournisseur"],
  ["marque", "Marque"], ["saison", "Saison"], ["collection", "Collection"],
] as const;
export type CleCritere = (typeof CRITERES)[number][0];
export const listeCritere = (v?: string) => (v ? v.split("|").filter(Boolean) : []);

/** Valeur d'un critère pour un article : un article dimensionné reprend celle de son générique quand sa fiche ne l'a pas. */
export const valeurCritere = (byId: Map<string, ArticleRow>, r: ArticleRow, k: CleCritere) => (r[k] || (r.parentId ? byId.get(r.parentId)?.[k] ?? "" : "")).trim();

/** Articles qui répondent aux critères (classement, origine, recherche, stock non nul, dimensions). Aucun critère = tous. */
export function repondAuxCriteres(byId: Map<string, ArticleRow>, r: ArticleRow, sp: Record<string, string | undefined>, dc: DimCrit, di: Map<string, DimInfo> | null) {
  const q = (sp.q ?? "").trim().toLowerCase();
  return CRITERES.every(([k]) => { const c = listeCritere(sp[k]); return !c.length || c.includes(valeurCritere(byId, r, k)); })
    && (!q || `${r.sku} ${r.name} ${r.codes.join(" ")}`.toLowerCase().includes(q))
    && (sp.stock !== "1" || (r.stock ?? 0) !== 0)
    && (!di || !hasDimCrit(dc) || matchDims(di.get(r.id), dc));
}
