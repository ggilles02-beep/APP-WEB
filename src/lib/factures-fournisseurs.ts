export const STATUTS_FF: Record<string, { label: string; color: string; bg: string }> = {
  a_payer: { label: "À payer", color: "#92400e", bg: "#fef3c7" },
  payee: { label: "Payée", color: "#047857", bg: "#d1fae5" },
  annulee: { label: "Annulée", color: "#991b1b", bg: "#fee2e2" },
};
export const refFf = (n: number) => "FF" + String(n).padStart(5, "0");
/** Quantité d'une ligne de réception restant à facturer. */
export const resteAFacturer = (l: { qty: number; facture?: number }) => Math.max(0, Math.round((l.qty - (l.facture ?? 0)) * 1000) / 1000);
