// Frais et taxes du pied de pièce, activables par nature de document (GYL 9 déc. : Paramètres › Documents).
import type { NatureDoc } from "@/lib/documents";

export type CleZone = "port" | "frais" | "taxes" | "eco";
export type ModeZone = "montant" | "pourcent";
/** Réglage d'une zone : active, mode de calcul, TVA (-1 = non soumis), entre dans le prix de revient, saisie à la ligne (éco). */
export type ZoneConf = { actif: boolean; mode: ModeZone; tva: number; revient: boolean; ligne?: boolean };
export type TaxesNature = Record<CleZone, ZoneConf>;

export const ZONES: { cle: CleZone; label: string }[] = [
  { cle: "port", label: "Port" },
  { cle: "frais", label: "Frais autres" },
  { cle: "taxes", label: "Taxes" },
  { cle: "eco", label: "Éco-participation" },
];
export const NATURES_ACHAT: NatureDoc[] = ["achat_commande", "annonce", "reception", "achat_facture", "achat_avoir"];

/** Valeurs par défaut : achats avec tout, ventes avec le port seulement. */
export function defautNature(n: NatureDoc): TaxesNature {
  const achat = NATURES_ACHAT.includes(n);
  return {
    port: { actif: true, mode: "montant", tva: 2000, revient: true },
    frais: { actif: achat, mode: "montant", tva: 2000, revient: true },
    taxes: { actif: achat, mode: "montant", tva: -1, revient: true },
    eco: { actif: achat, mode: "montant", tva: 2000, revient: true, ligne: achat },
  };
}

export function taxesNature(company: Record<string, unknown> | undefined, n: NatureDoc): TaxesNature {
  const d = defautNature(n);
  const all = company?.taxesPieces as Record<string, Partial<Record<CleZone, Partial<ZoneConf>>>> | undefined;
  const c = all?.[n] ?? {};
  return Object.fromEntries(ZONES.map(({ cle }) => [cle, { ...d[cle], ...(c[cle] ?? {}) }])) as TaxesNature;
}
