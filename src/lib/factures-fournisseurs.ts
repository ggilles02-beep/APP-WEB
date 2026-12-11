export const STATUTS_FF: Record<string, { label: string; color: string; bg: string }> = {
  a_payer: { label: "À payer", color: "#92400e", bg: "#fef3c7" },
  payee: { label: "Payée", color: "#047857", bg: "#d1fae5" },
  annulee: { label: "Annulée", color: "#991b1b", bg: "#fee2e2" },
};
export const refFf = (n: number) => "FF" + String(n).padStart(5, "0");
/** Quantité d'une ligne de réception restant à facturer. */
export const resteAFacturer = (l: { qty: number; facture?: number }) => Math.max(0, Math.round((l.qty - (l.facture ?? 0)) * 1000) / 1000);

/** Natures de pièces fournisseur (GYL 9 déc. : « rajouter avoir sur stock et financier »). */
export type TypeFf = "facture" | "retour" | "avoir_stock" | "avoir";
export const TYPES_FF: Record<TypeFf, { label: string; court: string; prefixe: string }> = {
  facture: { label: "Facture fournisseur", court: "Facture", prefixe: "FF" },
  retour: { label: "Retour fournisseur", court: "Retour", prefixe: "RF" },
  avoir_stock: { label: "Avoir fournisseur sur stock", court: "Avoir sur stock", prefixe: "AFS" },
  avoir: { label: "Avoir fournisseur financier", court: "Avoir financier", prefixe: "AFF" },
};
export const estTypeFf = (t: unknown): t is TypeFf => typeof t === "string" && t in TYPES_FF;
/** Libellé de statut d'une pièce fournisseur selon sa nature. */
export const libelleStatutFf = (type: string, status: string) =>
  type === "retour" ? (status === "a_payer" ? "À créditer" : status === "payee" ? "Crédité" : "Annulé") : type !== "facture" && status === "a_payer" ? "À imputer ou rembourser" : type !== "facture" && status === "payee" ? "Soldé" : null;
export const refPieceFf = (type: string, n: number) => (TYPES_FF[type as TypeFf]?.prefixe ?? "FF") + String(n).padStart(5, "0");
/** Un avoir vient en déduction (montants négatifs dans les listes, les totaux et la trésorerie). */
export const signeFf = (type: string) => (type === "facture" ? 1 : -1);
