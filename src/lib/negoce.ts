import { calculPied, type Pied } from "@/lib/pied";
// Vente négoce : devis, commandes clients, bons de livraison, factures (pièces de vente hors caisse, prix HT).
import type { NegoceLine } from "@/db/schema";

export type TypeDoc = "devis" | "proforma" | "commande" | "preparation" | "livraison" | "facture" | "acompte" | "retour" | "avoir" | "avoir_stock";
export const TYPES: Record<TypeDoc, { label: string; court: string; prefixe: string; pluriel: string; aide: string; obligatoire?: boolean }> = {
  devis: { label: "Devis", court: "Devis", prefixe: "D", pluriel: "Devis", aide: "Proposition de prix, se transforme en commande.", obligatoire: true },
  proforma: { label: "Facture proforma", court: "Proforma", prefixe: "PF", pluriel: "Proformas", aide: "Facture provisoire (paiement d'avance, douane) ; devient commande ou facture." },
  commande: { label: "Commande client", court: "Commande", prefixe: "CC", pluriel: "Commandes clients", aide: "Commande ferme, livrée en une ou plusieurs fois.", obligatoire: true },
  preparation: { label: "Bon de préparation", court: "Préparation", prefixe: "BP", pluriel: "Bons de préparation", aide: "Liste à préparer en réserve avant la livraison (le stock sort à la livraison)." },
  livraison: { label: "Bon de livraison", court: "Livraison", prefixe: "BL", pluriel: "Bons de livraison", aide: "Marchandise remise au client : sortie de stock.", obligatoire: true },
  facture: { label: "Facture", court: "Facture", prefixe: "F", pluriel: "Factures", aide: "Pièce comptable, numérotée sans trou, non modifiable.", obligatoire: true },
  acompte: { label: "Facture d'acompte", court: "Acompte", prefixe: "FA", pluriel: "Factures d'acompte", aide: "Acompte demandé sur une commande, déduit de la facture finale." },
  retour: { label: "Bon de retour", court: "Retour", prefixe: "BR", pluriel: "Bons de retour", aide: "Marchandise rendue par le client : entrée en stock, puis avoir." },
  avoir: { label: "Avoir financier", court: "Avoir financier", prefixe: "AV", pluriel: "Avoirs financiers", aide: "Remise ou correction de prix sur une facture, ou crédit d'un bon de retour : pas de mouvement de stock." },
  avoir_stock: { label: "Avoir sur stock", court: "Avoir sur stock", prefixe: "AVS", pluriel: "Avoirs sur stock", aide: "Marchandise reprise au client et créditée en une seule pièce : entrée en stock." },
};
export const estType = (t: unknown): t is TypeDoc => typeof t === "string" && t in TYPES;

type St = { label: string; color: string; bg: string };
const s = (label: string, color: string, bg: string): St => ({ label, color, bg });
export const STATUTS: Record<TypeDoc, Record<string, St>> = {
  proforma: {
    brouillon: s("Brouillon", "#475467", "#f2f4f7"), envoye: s("Envoyée", "#0e3a5f", "#dcebf7"), refuse: s("Refusée", "#991b1b", "#fee2e2"), transforme: s("Transformée", "#b4600f", "#fde9d2"),
  },
  preparation: { a_preparer: s("À préparer", "#0e3a5f", "#dcebf7"), preparee: s("Préparée", "#92400e", "#fef3c7"), livree: s("Livrée", "#047857", "#d1fae5") },
  acompte: { a_regler: s("À régler", "#92400e", "#fef3c7"), reglee: s("Réglée", "#047857", "#d1fae5"), deduit: s("Déduit de la facture", "#b4600f", "#fde9d2") },
  retour: { recu: s("À créditer", "#92400e", "#fef3c7"), credite: s("Crédité", "#047857", "#d1fae5") },
  avoir: { a_rembourser: s("À rembourser ou imputer", "#92400e", "#fef3c7"), rembourse: s("Soldé", "#047857", "#d1fae5") },
  avoir_stock: { a_rembourser: s("À rembourser ou imputer", "#92400e", "#fef3c7"), rembourse: s("Soldé", "#047857", "#d1fae5") },
  devis: {
    brouillon: s("Brouillon", "#475467", "#f2f4f7"), envoye: s("Envoyé", "#0e3a5f", "#dcebf7"), accepte: s("Accepté", "#047857", "#d1fae5"),
    refuse: s("Refusé", "#991b1b", "#fee2e2"), transforme: s("Transformé en commande", "#b4600f", "#fde9d2"), a_renvoyer: s("À renvoyer au client", "#9a3412", "#ffedd5"), remplace: s("Remplacé", "#475467", "#f2f4f7"), vendu: s("Transformé en vente", "#b4600f", "#fde9d2"), facture: s("Facturé", "#b4600f", "#fde9d2"),
  },
  commande: {
    en_cours: s("À livrer", "#0e3a5f", "#dcebf7"), en_preparation: s("En préparation", "#92400e", "#fef3c7"), partielle: s("Livrée en partie", "#92400e", "#fef3c7"), livree: s("Livrée", "#047857", "#d1fae5"),
    facturee: s("Facturée", "#b4600f", "#fde9d2"), soldee: s("Soldée", "#475467", "#f2f4f7"), annulee: s("Annulée", "#991b1b", "#fee2e2"),
  },
  livraison: { livree: s("À facturer", "#92400e", "#fef3c7"), facturee: s("Facturée", "#047857", "#d1fae5") },
  facture: { a_regler: s("À régler", "#92400e", "#fef3c7"), reglee: s("Réglée", "#047857", "#d1fae5") },
};
export const statutInitial: Record<TypeDoc, string> = { devis: "brouillon", proforma: "brouillon", commande: "en_cours", preparation: "a_preparer", livraison: "livree", facture: "a_regler", acompte: "a_regler", retour: "recu", avoir: "a_rembourser", avoir_stock: "a_rembourser" };

/** Effet sur le stock à la création d'une pièce. */
export const STOCK: Partial<Record<TypeDoc, "sortie" | "entree">> = { livraison: "sortie", facture: "sortie", retour: "entree", avoir_stock: "entree" };

/** Natures utilisées par l'entreprise (les natures « obligatoires » le sont toujours). */
export function naturesActives(company: Record<string, unknown> | undefined): TypeDoc[] {
  const n = company?.negoceNatures;
  const choisies = Array.isArray(n) ? n.filter(estType) : (Object.keys(TYPES) as TypeDoc[]);
  // Listes enregistrées avant l'avoir sur stock : il suit l'avoir.
  if (Array.isArray(n) && !company?.negoceNaturesAvs && choisies.includes("avoir")) choisies.push("avoir_stock");
  return (Object.keys(TYPES) as TypeDoc[]).filter((t) => TYPES[t].obligatoire || choisies.includes(t));
}
/** Pièces qui comptent en négatif (crédit client). */
export const signe = (type: string) => (type === "avoir" || type === "avoir_stock" ? -1 : 1);
export const estAvoir = (type: string) => type === "avoir" || type === "avoir_stock";
export const statut = (type: string, st: string): St => (estType(type) ? STATUTS[type][st] : undefined) ?? s(st, "#475467", "#f2f4f7");

/** Révision d'un devis : 1 → A, 2 → B… (le numéro reste celui du devis). */
export const lettreRevision = (n: number) => (n > 0 ? String.fromCharCode(64 + Math.min(26, n)) : "");
export const refDevis = (d: { type: string; number: number; infos?: { revision?: number } | null }) => `${refDoc(d.type, d.number)}${d.type === "devis" && d.infos?.revision ? `-${lettreRevision(d.infos.revision)}` : ""}`;
export const refDoc = (type: string, n: number) => `${estType(type) ? TYPES[type].prefixe : "?"}${String(n).padStart(5, "0")}`;

/** Une pièce se modifie tant qu'elle n'a rien déclenché (pas de livraison, pas de facture). */
export const modifiable = (d: { type: string; status: string; lines: NegoceLine[] }) =>
  (d.type === "devis" && (d.status === "brouillon" || d.status === "envoye" || d.status === "a_renvoyer") && d.lines.every((l) => !l.done)) ||
  (d.type === "proforma" && (d.status === "brouillon" || d.status === "envoye" || d.status === "accepte") && d.lines.every((l) => !l.done)) ||
  (d.type === "commande" && d.status === "en_cours" && d.lines.every((l) => !l.done));

/** Montant HT d'une ligne (remise déduite). */
export const ligneHt = (l: Pick<NegoceLine, "qty" | "priceCents" | "remisePct">) => Math.round(l.qty * l.priceCents * (1 - (l.remisePct || 0) / 100));

/** Totaux HT, TVA (par taux) et TTC, pied de pièce compris (remise globale, port). */
export function totaux(lines: NegoceLine[], pied?: Pied) {
  const bases = new Map<number, number>();
  for (const l of lines) bases.set(l.vatRate, (bases.get(l.vatRate) ?? 0) + ligneHt(l));
  const c = calculPied([...bases.entries()], pied);
  return { ht: c.htNet, tva: c.tva, ttc: c.ttc, brut: c.brut, remise: c.remiseCents, port: c.port, frais: c.frais, acompte: c.acompte, net: c.net, parTaux: c.parTaux.map((t) => [t.taux, { base: t.base, tva: t.tva }] as [number, { base: number; tva: number }]) };
}

export const MODES_REGLEMENT: Record<string, string> = { virement: "Virement", cheque: "Chèque", carte: "Carte", especes: "Espèces", lcr: "Traite / LCR", prelevement: "Prélèvement" };
