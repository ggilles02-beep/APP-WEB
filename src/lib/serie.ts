// Modification en série des articles (Data > Articles) : calcul pur, partagé entre l'aperçu (navigateur) et l'enregistrement (serveur).
import { arrondir, prixCalcule } from "@/lib/articles";

export type SerieRow = {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  priceCents: number;
  vatRate: number;
  costCents: number | null;
  active: boolean;
  kids: number;
  p: Record<string, string | boolean>;
};

export const CHAMPS_TEXTE = [
  { key: "rayon", label: "Rayon", liste: "rayons" },
  { key: "famille", label: "Famille", liste: "familles" },
  { key: "marque", label: "Marque", liste: "marques" },
  { key: "collection", label: "Collection", liste: "collections" },
  { key: "saison", label: "Saison", liste: "saisons" },
  { key: "fournisseur", label: "Fournisseur", liste: "fournisseurs" },
  { key: "familleComptable", label: "Famille comptable", liste: "famillesCompta" },
] as const;
export type ChampTexte = (typeof CHAMPS_TEXTE)[number]["key"];

export const CASES_SERIE = ["tenuStock", "remisableLigne", "remisablePied", "fidelite", "exclureReassort", "suspendu"] as const;
export type CaseSerie = (typeof CASES_SERIE)[number];

export type ModePrix = "fixe" | "pct" | "montant" | "coef";
export type Changements = {
  categoryId?: string; // "" = sans catégorie
  textes?: Partial<Record<ChampTexte, string>>; // "" = vider
  vatRate?: number;
  prix?: { mode: ModePrix; valeur: number; arrondi: string };
  pa?: { mode: "fixe" | "pct"; valeur: number };
  cases?: Partial<Record<CaseSerie, boolean>>;
  active?: boolean;
};

export type Resultat = {
  categoryId: string;
  vatRate: number;
  priceCents: number;
  costCents: number | null;
  active: boolean;
  p: Record<string, string | boolean>;
};

/** Valeurs d'un article après application des changements (l'ordre compte : prix d'achat, TVA, puis prix de vente). */
export function appliquer(r: SerieRow, c: Changements): Resultat {
  const p = { ...r.p };
  for (const [k, v] of Object.entries(c.textes ?? {})) if (v !== undefined) p[k] = v;
  // Nouvelle famille : la sous-famille de l'ancienne ne vaut plus.
  if (c.textes?.famille !== undefined && c.textes.famille !== r.p.famille && r.p.sousFamille) p.sousFamille = "";
  for (const [k, v] of Object.entries(c.cases ?? {})) if (v !== undefined) p[k] = v;
  const vatRate = c.vatRate ?? r.vatRate;
  let costCents = r.costCents;
  if (c.pa) {
    if (c.pa.mode === "fixe") costCents = Math.max(0, Math.round(c.pa.valeur * 100));
    else if (costCents != null) costCents = Math.max(0, Math.round(costCents * (1 + c.pa.valeur / 100)));
  }
  let priceCents = r.priceCents;
  if (c.prix) {
    const { mode, valeur, arrondi } = c.prix;
    if (mode === "fixe") priceCents = arrondir(valeur * 100, arrondi);
    else if (mode === "pct") priceCents = arrondir(r.priceCents * (1 + valeur / 100), arrondi);
    else if (mode === "montant") priceCents = arrondir(r.priceCents + valeur * 100, arrondi);
    else if (mode === "coef" && costCents != null && costCents > 0) priceCents = prixCalcule(costCents, valeur, vatRate, arrondi);
    priceCents = Math.max(0, priceCents);
  } else if (c.vatRate !== undefined && c.vatRate !== r.vatRate) {
    // TVA changée sans toucher au prix : le prix TTC est conservé.
    priceCents = r.priceCents;
  }
  return {
    categoryId: c.categoryId ?? r.categoryId,
    vatRate,
    priceCents,
    costCents,
    active: c.active ?? r.active,
    p,
  };
}

export function rienAChanger(c: Changements) {
  return (
    c.categoryId === undefined &&
    !Object.values(c.textes ?? {}).some((v) => v !== undefined) &&
    c.vatRate === undefined &&
    !c.prix &&
    !c.pa &&
    !Object.values(c.cases ?? {}).some((v) => v !== undefined) &&
    c.active === undefined
  );
}
