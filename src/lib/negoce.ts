// Vente négoce : devis, commandes clients, bons de livraison, factures (pièces de vente hors caisse, prix HT).
import type { NegoceLine } from "@/db/schema";

export type TypeDoc = "devis" | "commande" | "livraison" | "facture";
export const TYPES: Record<TypeDoc, { label: string; court: string; prefixe: string; pluriel: string }> = {
  devis: { label: "Devis", court: "Devis", prefixe: "D", pluriel: "Devis" },
  commande: { label: "Commande client", court: "Commande", prefixe: "CC", pluriel: "Commandes clients" },
  livraison: { label: "Bon de livraison", court: "Livraison", prefixe: "BL", pluriel: "Bons de livraison" },
  facture: { label: "Facture", court: "Facture", prefixe: "F", pluriel: "Factures" },
};
export const estType = (t: unknown): t is TypeDoc => typeof t === "string" && t in TYPES;

type St = { label: string; color: string; bg: string };
const s = (label: string, color: string, bg: string): St => ({ label, color, bg });
export const STATUTS: Record<TypeDoc, Record<string, St>> = {
  devis: {
    brouillon: s("Brouillon", "#475467", "#f2f4f7"), envoye: s("Envoyé", "#1d4ed8", "#dbeafe"), accepte: s("Accepté", "#047857", "#d1fae5"),
    refuse: s("Refusé", "#991b1b", "#fee2e2"), transforme: s("Transformé en commande", "#5b21b6", "#ede9fe"),
  },
  commande: {
    en_cours: s("À livrer", "#1d4ed8", "#dbeafe"), partielle: s("Livrée en partie", "#92400e", "#fef3c7"), livree: s("Livrée", "#047857", "#d1fae5"),
    facturee: s("Facturée", "#5b21b6", "#ede9fe"), soldee: s("Soldée", "#475467", "#f2f4f7"), annulee: s("Annulée", "#991b1b", "#fee2e2"),
  },
  livraison: { livree: s("À facturer", "#92400e", "#fef3c7"), facturee: s("Facturée", "#047857", "#d1fae5") },
  facture: { a_regler: s("À régler", "#92400e", "#fef3c7"), reglee: s("Réglée", "#047857", "#d1fae5") },
};
export const statutInitial: Record<TypeDoc, string> = { devis: "brouillon", commande: "en_cours", livraison: "livree", facture: "a_regler" };
export const statut = (type: string, st: string): St => (estType(type) ? STATUTS[type][st] : undefined) ?? s(st, "#475467", "#f2f4f7");

export const refDoc = (type: string, n: number) => `${estType(type) ? TYPES[type].prefixe : "?"}${String(n).padStart(5, "0")}`;

/** Une pièce se modifie tant qu'elle n'a rien déclenché (pas de livraison, pas de facture). */
export const modifiable = (d: { type: string; status: string; lines: NegoceLine[] }) =>
  (d.type === "devis" && (d.status === "brouillon" || d.status === "envoye" || d.status === "accepte")) ||
  (d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done));

/** Montant HT d'une ligne (remise déduite). */
export const ligneHt = (l: Pick<NegoceLine, "qty" | "priceCents" | "remisePct">) => Math.round(l.qty * l.priceCents * (1 - (l.remisePct || 0) / 100));

/** Totaux HT, TVA (par taux) et TTC. */
export function totaux(lines: NegoceLine[]) {
  const parTaux = new Map<number, { base: number; tva: number }>();
  for (const l of lines) {
    const ht = ligneHt(l);
    const t = parTaux.get(l.vatRate) ?? { base: 0, tva: 0 };
    t.base += ht;
    parTaux.set(l.vatRate, t);
  }
  let tva = 0;
  for (const [rate, t] of parTaux) { t.tva = Math.round((t.base * rate) / 10000); tva += t.tva; }
  const ht = [...parTaux.values()].reduce((a, t) => a + t.base, 0);
  return { ht, tva, ttc: ht + tva, parTaux: [...parTaux.entries()].sort((a, b) => a[0] - b[0]) };
}

export const MODES_REGLEMENT: Record<string, string> = { virement: "Virement", cheque: "Chèque", carte: "Carte", especes: "Espèces", lcr: "Traite / LCR", prelevement: "Prélèvement" };
