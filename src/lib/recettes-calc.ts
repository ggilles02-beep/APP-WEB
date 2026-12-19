// Calcul du coût de revient d'une fiche technique (pur : utilisable côté serveur et dans l'éditeur).
export const ALLERGENES = [
  ["gluten", "Gluten"], ["crustaces", "Crustacés"], ["oeufs", "Œufs"], ["poisson", "Poisson"], ["arachides", "Arachides"], ["soja", "Soja"], ["lait", "Lait"],
  ["fruits_coque", "Fruits à coque"], ["celeri", "Céleri"], ["moutarde", "Moutarde"], ["sesame", "Sésame"], ["sulfites", "Sulfites"], ["lupin", "Lupin"], ["mollusques", "Mollusques"],
] as const;
export const ALLERGENE_LABEL: Record<string, string> = Object.fromEntries(ALLERGENES);

type Famille = "masse" | "volume" | "piece";
const UNITES: Record<string, [Famille, number]> = {
  mg: ["masse", 0.000001], g: ["masse", 0.001], kg: ["masse", 1],
  ml: ["volume", 0.001], cl: ["volume", 0.01], dl: ["volume", 0.1], l: ["volume", 1],
};
export const UNITES_RECETTE = ["g", "kg", "ml", "cl", "dl", "l", "pièce"] as const;
function norm(u: string) { return u.trim().toLowerCase().replace(/\./g, "").replace("litre", "l").replace("litres", "l").replace("gramme", "g").replace("grammes", "g"); }
export function infoUnite(u: string): [Famille, number] { return UNITES[norm(u)] ?? ["piece", 1]; }
/** Convertit une quantité d'une unité à une autre de la même famille ; sinon la quantité est prise telle quelle. */
export function convertir(qte: number, de: string, vers: string): number {
  const [fa, ka] = infoUnite(de), [fb, kb] = infoUnite(vers);
  if (fa !== fb || fa === "piece") return qte;
  return (qte * ka) / kb;
}

export type LigneCalc = { coutUnitaireCents: number; uniteIngredient: string; qte: number; unite: string };
export type FicheCalc = { rendement: number; pertePct: number; minutes: number; tauxHoraireCents: number; fraisCents: number };
export type Cout = { matiereCents: number; moCents: number; fraisCents: number; totalCents: number; parUniteCents: number };

/** Coût d'un lot : matières (avec perte) + main-d'œuvre + frais, puis coût par unité de rendement. */
export function calculerCout(f: FicheCalc, lignes: LigneCalc[]): Cout {
  const brut = lignes.reduce((n, l) => n + convertir(l.qte, l.unite || l.uniteIngredient, l.uniteIngredient) * l.coutUnitaireCents, 0);
  const perte = Math.min(Math.max(f.pertePct, 0), 95) / 100;
  const matiere = brut / (1 - perte);
  const mo = (Math.max(f.minutes, 0) / 60) * Math.max(f.tauxHoraireCents, 0);
  const total = matiere + mo + Math.max(f.fraisCents, 0);
  const r = f.rendement > 0 ? f.rendement : 1;
  return { matiereCents: Math.round(matiere), moCents: Math.round(mo), fraisCents: Math.max(f.fraisCents, 0), totalCents: Math.round(total), parUniteCents: Math.round(total / r) };
}

/** Prix de vente TTC conseillé pour atteindre la marge cible (en % du prix HT), arrondi au centime. */
export function prixConseille(coutCents: number, margePct: number, tvaCentiemes: number): number {
  const m = Math.min(Math.max(margePct, 0), 95) / 100;
  const ht = coutCents / (1 - m);
  return Math.round(ht * (1 + tvaCentiemes / 10000));
}
