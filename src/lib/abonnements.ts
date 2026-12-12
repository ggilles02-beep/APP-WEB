// Abonnements (facturation récurrente) et courriers de relance (GYL 12 déc.).
export const PERIODES = { mensuelle: { label: "Mensuelle", mois: 1 }, trimestrielle: { label: "Trimestrielle", mois: 3 }, annuelle: { label: "Annuelle", mois: 12 } } as const;
export type Periodicite = keyof typeof PERIODES;
export const estPeriode = (p: unknown): p is Periodicite => typeof p === "string" && p in PERIODES;
export const STATUTS_ABO: Record<string, { label: string; color: string; bg: string }> = {
  actif: { label: "Actif", color: "#047857", bg: "#d1fae5" },
  suspendu: { label: "Suspendu", color: "#92400e", bg: "#fef3c7" },
  resilie: { label: "Résilié", color: "#991b1b", bg: "#fee2e2" },
  termine: { label: "Terminé", color: "#475467", bg: "#f2f4f7" },
};

/** Date de l'échéance « n » mois après « d », au jour demandé (1 à 28). */
export function ajouterMois(d: string, n: number, jour: number) {
  const [y, m] = d.split("-").map(Number);
  const t = (y * 12 + (m - 1)) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-${String(Math.min(28, Math.max(1, jour))).padStart(2, "0")}`;
}
/** Première échéance : le jour choisi du mois de départ, ou du mois suivant si ce jour est déjà passé. */
export function premiereEcheance(debut: string, jour: number) {
  const j = Math.min(28, Math.max(1, jour));
  const c = `${debut.slice(0, 7)}-${String(j).padStart(2, "0")}`;
  return c >= debut ? c : ajouterMois(debut, 1, j);
}

// ---- Relances à 3 niveaux ----
export type ModeleRelance = { objet: string; corps: string };
export const NIVEAUX_RELANCE = [1, 2, 3] as const;
export const LIBELLE_RELANCE: Record<number, string> = { 1: "1re relance", 2: "2e relance", 3: "3e relance (mise en demeure)" };
export const CHAMPS_RELANCE = ["client", "numero", "date", "echeance", "montant", "retard", "societe", "relances"] as const;
export const MODELES_RELANCE_DEFAUT: Record<number, ModeleRelance> = {
  1: { objet: "Rappel : facture {numero} échue", corps: "Madame, Monsieur,\n\nSauf erreur ou omission de notre part, la facture {numero} du {date}, d'un montant de {montant} TTC, échue le {echeance}, reste à ce jour impayée ({retard} jours de retard).\n\nNous vous remercions de bien vouloir procéder à son règlement dans les meilleurs délais. Si votre paiement a été effectué entre-temps, merci de ne pas tenir compte de ce courrier.\n\nCordialement,\n{societe}" },
  2: { objet: "Deuxième relance : facture {numero} impayée", corps: "Madame, Monsieur,\n\nMalgré notre précédent rappel, la facture {numero} du {date} d'un montant de {montant} TTC, échue le {echeance}, n'est toujours pas réglée ({retard} jours de retard).\n\nNous vous demandons de régulariser cette situation sous huit jours. À défaut, nous serons contraints d'engager des démarches plus formelles.\n\nCordialement,\n{societe}" },
  3: { objet: "Mise en demeure de payer : facture {numero}", corps: "Madame, Monsieur,\n\nNos relances précédentes étant restées sans effet, nous vous mettons en demeure de régler sous huit jours la facture {numero} du {date}, d'un montant de {montant} TTC, échue le {echeance} ({retard} jours de retard).\n\nPassé ce délai, nous engagerons le recouvrement de la créance, les pénalités de retard et l'indemnité forfaitaire de 40 € pour frais de recouvrement étant dues de plein droit.\n\nVeuillez agréer, Madame, Monsieur, l'expression de nos salutations distinguées.\n{societe}" },
};
/** Modèles de courrier : réglages « Relances de factures » d'Administration (repli sur les modèles fournis). */
export function lireModelesRelance(r: Record<string, unknown> | undefined): Record<number, ModeleRelance> {
  const res: Record<number, ModeleRelance> = {};
  const t = (v: unknown, d: string) => (typeof v === "string" && v.trim() ? v : d);
  for (const n of NIVEAUX_RELANCE) res[n] = { objet: t(r?.[`objet${n}`], MODELES_RELANCE_DEFAUT[n].objet), corps: t(r?.[`corps${n}`], MODELES_RELANCE_DEFAUT[n].corps) };
  return res;
}
export function remplirRelance(texte: string, v: Record<(typeof CHAMPS_RELANCE)[number], string>) {
  return texte.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k as keyof typeof v] : m));
}
export const joursRetard = (echeance: string, aujourdhui: string) => Math.max(0, Math.round((Date.parse(aujourdhui) - Date.parse(echeance)) / 86400000));
