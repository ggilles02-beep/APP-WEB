import type { ColDef } from "@/components/TableauColonnes";
import { dimensionsFor } from "@/lib/societe";
import type { TenantSettings } from "@/lib/metiers";
import { dimsUtiles } from "@/lib/stock-colonnes";
import { dimInfos } from "@/lib/dimfiltre";

/** Une colonne par dimension du masque (Taille, Couleur… selon les noms réglés), pour les listes de ventes. */
export function colonnesDimensions(s: TenantSettings, metier: string): ColDef[] {
  const d = dimensionsFor(s, metier);
  if (!d.actif) return [];
  const utiles = dimsUtiles(s, metier);
  return d.noms.slice(0, d.nb).map((nom, i) => ({ cle: `dim${i + 1}`, label: nom, groupe: "Article", dimUtile: i < 2 && utiles.has(i + 1) }));
}
/** Valeur de chaque dimension d'un article vendu, pour remplir les colonnes. */
export async function valeursDimensions(tenantId: string) {
  return dimInfos(tenantId);
}
