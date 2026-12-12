import type { ColDef } from "@/components/TableauColonnes";
import type { ArticleRow } from "@/lib/recherche";
import { dimensionsFor } from "@/lib/societe";
import { lirePreference } from "@/app/app/preferences-actions";
import type { TenantSettings } from "@/lib/metiers";

/** Colonnes « article » communes à tous les écrans de stock (identification, classement, dimensions). */
export function colonnesArticle(s: TenantSettings, metier: string, sans: string[] = []): ColDef[] {
  const dims = dimensionsFor(s, metier);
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
    ...(dims.actif ? Array.from({ length: dims.nb }, (_, i) => ({ cle: `dim${i + 1}`, label: dims.noms[i], groupe: "Dimensions" })) : []),
  ];
  return l.filter((c) => !sans.includes(c.cle));
}
export function cellulesArticle(a: ArticleRow | undefined, nbDims: number, sku = ""): Record<string, string> {
  const c: Record<string, string> = {
    code: a?.sku ?? sku, ean: a?.codes[0] ?? "", autres: (a?.codes ?? []).slice(1).join(" "), name: a?.name ?? "", type: a?.typeLabel ?? "", cat: a?.category ?? "",
    rayon: a?.rayon ?? "", famille: a?.famille ?? "", sousFamille: a?.sousFamille ?? "", marque: a?.marque ?? "", saison: a?.saison ?? "",
    collection: a?.collection ?? "", fournisseur: a?.fournisseur ?? "", unite: a?.unite ?? "",
  };
  for (let i = 1; i <= nbDims; i++) c[`dim${i}`] = a?.dimVals[i] ?? "";
  return c;
}
/** Colonnes affichées (et leur ordre) mémorisées par utilisateur pour un tableau, sinon la sélection par défaut. */
export async function colonnesInitiales(tableId: string, colonnes: ColDef[], defaut: string[]) {
  const prefs = (await lirePreference("colonnes_tableaux")) as Record<string, string[]> | null;
  const connues = new Set(colonnes.map((c) => c.cle));
  return (prefs?.[tableId] ?? defaut).filter((c) => connues.has(c));
}
