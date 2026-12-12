import type { ColDef } from "@/components/TableauColonnes";
import type { ArticleRow } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { dimOptions } from "@/lib/dimfiltre";
import { lirePreference } from "@/app/app/preferences-actions";
import type { TenantSettings } from "@/lib/metiers";

/** Dimensions utilisées par les masques (sinon les deux premières). */
export function dimsUtiles(s: TenantSettings, metier: string) {
  const u = new Set(dimOptions(s, metier).masques.flatMap((m) => m.dims));
  if (!u.size) { u.add(1); u.add(2); }
  return u;
}
/** Colonnes « article » communes à tous les écrans de stock (identification, classement, dimensions). */
export function colonnesArticle(s: TenantSettings, metier: string, sans: string[] = []): ColDef[] {
  const dims = dimensionsFor(s, metier);
  // Dimensions réellement utilisées par les masques (sinon les deux premières) : ce sont elles qui s'affichent par défaut.
  const utiles = dimsUtiles(s, metier);
  const l: ColDef[] = [
    { cle: "code", label: "Code article", groupe: "Identification" },
    { cle: "ean", label: "Code-barres", groupe: "Identification" },
    { cle: "autres", label: "Autres codes", groupe: "Identification" },
    { cle: "name", label: "Désignation", groupe: "Identification" },
    { cle: "type", label: "Type", groupe: "Identification" },
    { cle: "cat", label: "Catégorie", groupe: "Classement" },
    { cle: "rayon", label: "Rayon", groupe: "Classement" },
    { cle: "famille", label: "Famille", groupe: "Classement" },
    { cle: "sousFamille", label: "Sous-famille", groupe: "Classement" },
    { cle: "marque", label: "Marque", groupe: "Classement" },
    { cle: "saison", label: "Saison", groupe: "Classement" },
    { cle: "collection", label: "Collection", groupe: "Classement" },
    { cle: "fournisseur", label: "Fournisseur", groupe: "Classement" },
    { cle: "unite", label: "Unité", groupe: "Classement" },
    { cle: "codeCat", label: "Code catégorie", groupe: "Codes" },
    { cle: "codeRayon", label: "Code rayon", groupe: "Codes" },
    { cle: "codeFamille", label: "Code famille", groupe: "Codes" },
    { cle: "codeSousFamille", label: "Code sous-famille", groupe: "Codes" },
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dim${i + 1}`, label: dims.noms[i], groupe: "Dimensions", dimUtile: utiles.has(i + 1) })) : []),
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dimc${i + 1}`, label: `Code ${dims.noms[i].toLowerCase()}`, groupe: "Codes" })) : []),
  ];
  return l.filter((c) => !sans.includes(c.cle));
}
export function cellulesArticle(a: ArticleRow | undefined, nbDims: number, sku = ""): Record<string, string> {
  const c: Record<string, string> = {
    code: a?.sku ?? sku, ean: a?.codes[0] ?? "", autres: (a?.codes ?? []).slice(1).join(" "), name: a?.designation ?? a?.name ?? "", type: a?.typeLabel ?? "", cat: a?.category ?? "",
    rayon: a?.rayon ?? "", famille: a?.famille ?? "", sousFamille: a?.sousFamille ?? "", marque: a?.marque ?? "", saison: a?.saison ?? "",
    collection: a?.collection ?? "", fournisseur: a?.fournisseur ?? "", unite: a?.unite ?? "",
  };
  c.codeCat = a?.codeCategorie ?? ""; c.codeRayon = a?.codeRayon ?? ""; c.codeFamille = a?.codeFamille ?? ""; c.codeSousFamille = a?.codeSousFamille ?? "";
  for (let i = 1; i <= nbDims; i++) { c[`dim${i}`] = a?.dimVals[i] ?? ""; c[`dimc${i}`] = a?.dimCodes[i] ?? ""; }
  return c;
}
/** Colonnes affichées (et leur ordre) mémorisées par utilisateur pour un tableau, sinon la sélection par défaut. */
export async function colonnesInitiales(tableId: string, colonnes: ColDef[], defaut: string[]) {
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const connues = new Set(colonnes.map((c) => c.cle));
  const dimCols0 = colonnes.filter((c) => /^dim\d$/.test(c.cle) && c.dimUtile).map((c) => c.cle);
  if (prefs?.[tableId]) {
    const l = prefs[tableId].filter((c) => connues.has(c));
    // Anciens choix (avant « une colonne par dimension ») : on ajoute les colonnes de dimensions après la désignation, une seule fois.
    if (!prefs[`v2:${tableId}`] && dimCols0.length && !l.some((c) => /^dim\d$/.test(c))) {
      const i = l.findIndex((c) => c === "name" || c === "article");
      return [...l.slice(0, i + 1), ...dimCols0, ...l.slice(i + 1)];
    }
    return l;
  }
  // Par défaut, chaque dimension (Taille, Couleur…) a sa colonne, juste après la désignation, quand les dimensions sont actives ; la colonne « Dimension » en un seul texte disparaît.
  const dimCols = colonnes.filter((c) => /^dim\d$/.test(c.cle) && c.dimUtile).map((c) => c.cle);
  const base = defaut.filter((c) => c !== "dimension" && c !== "dim");
  const i = base.findIndex((c) => c === "name" || c === "article");
  const avecDims = dimCols.length ? [...base.slice(0, i + 1), ...dimCols, ...base.slice(i + 1)] : base;
  return avecDims.filter((c) => connues.has(c));
}

/** Toutes les colonnes de prix et de valeur proposées de la même façon dans les écrans de stock (GYL 12 déc.) ; « qte » = quantité de la ligne pour les valeurs. */
export function colonnesPrix(libelleQte = ""): ColDef[] {
  const g = "Prix et valeurs";
  return [
    { cle: "pv", label: "Prix vente TTC", groupe: g, num: true },
    { cle: "pvht", label: "Prix vente HT", groupe: g, num: true },
    { cle: "pa", label: "Prix d'achat HT", groupe: g, num: true },
    { cle: "pr", label: "Prix de revient", groupe: g, num: true },
    { cle: "dernierPr", label: "Dernier prix de revient", groupe: g, num: true },
    { cle: "valA", label: `Valeur (achat)${libelleQte}`, groupe: g, num: true },
    { cle: "valR", label: `Valeur (revient)${libelleQte}`, groupe: g, num: true },
    { cle: "valV", label: `Valeur (vente HT)${libelleQte}`, groupe: g, num: true },
    { cle: "valVT", label: `Valeur (vente TTC)${libelleQte}`, groupe: g, num: true },
  ];
}
const eur = (c: number) => (c / 100).toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
export function cellulesPrix(a: ArticleRow | undefined, qte: number): Record<string, string> {
  if (!a) return {};
  const q = Math.max(0, qte);
  const ht = Math.round(a.priceCents / (1 + a.vatRate / 10000));
  const v = (c: number | null, m = 1) => (c == null ? "—" : eur(Math.round(c * m)));
  return {
    pv: eur(a.priceCents), pvht: eur(ht), pa: v(a.costCents), pr: v(a.revientCents), dernierPr: v(a.dernierRevientCents),
    valA: v(a.costCents, q), valR: v(a.revientCents, q), valV: eur(ht * q), valVT: eur(a.priceCents * q),
  };
}
