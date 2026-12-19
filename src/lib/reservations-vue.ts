export const STATUTS_RESA: Record<string, { label: string; ton: string }> = {
  active: { label: "En cours", ton: "#9a3412" }, retiree: { label: "Retirée", ton: "#047857" }, annulee: { label: "Annulée", ton: "#6b7280" }, expiree: { label: "Expirée", ton: "#991b1b" },
};
export const SORT_ARRHES: Record<string, string> = { imputees: "Imputées au ticket", gardees: "Conservées", remboursees: "Remboursées" };
export const refResa = (n: number) => `R-${String(n).padStart(6, "0")}`;
