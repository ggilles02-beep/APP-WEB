// Mises en page du ticket de caisse (GYL 10 déc.) : plusieurs modèles prêts à l'emploi, dupliquables et modifiables
// (largeur, police, informations imprimées, ordre des blocs). Les mentions obligatoires restent toujours imprimées.
export type BlocTicket = "logo" | "entete" | "coordonnees" | "titre" | "numero" | "date" | "vendeur" | "client" | "infos" | "lignes" | "total" | "reglements" | "points" | "tva" | "pied" | "empreinte";
export const BLOCS_TICKET: { key: BlocTicket; label: string; obligatoire?: boolean }[] = [
  { key: "logo", label: "Logo" },
  { key: "entete", label: "Nom en tête", obligatoire: true },
  { key: "coordonnees", label: "Coordonnées (adresse, SIRET, TVA)", obligatoire: true },
  { key: "titre", label: "Titre (ex. TICKET CADEAU)" },
  { key: "numero", label: "Numéro du ticket", obligatoire: true },
  { key: "date", label: "Date et heure", obligatoire: true },
  { key: "vendeur", label: "Vendeur" },
  { key: "client", label: "Client" },
  { key: "infos", label: "Table, couverts, service…" },
  { key: "lignes", label: "Articles", obligatoire: true },
  { key: "total", label: "Total TTC", obligatoire: true },
  { key: "reglements", label: "Règlements" },
  { key: "points", label: "Points fidélité" },
  { key: "tva", label: "Détail de la TVA" },
  { key: "pied", label: "Message de bas de ticket" },
  { key: "empreinte", label: "Empreinte de sécurité" },
];
export const ORDRE_TICKET: BlocTicket[] = BLOCS_TICKET.map((b) => b.key);
/** Blocs dont l'affichage suit les cases générales (Paramètres › Modèle de ticket ou fiche de la caisse). */
export const SUIT_OPTIONS: Partial<Record<BlocTicket, "showLogo" | "showSeller" | "showCustomer" | "showVatDetail" | "showHash">> = {
  logo: "showLogo", vendeur: "showSeller", client: "showCustomer", tva: "showVatDetail", empreinte: "showHash",
};

export type MiseTicket = {
  id: string; nom: string; fourni?: boolean;
  largeur: 0 | 58 | 80; // 0 = selon l'imprimante de la caisse
  police: "mono" | "sans";
  taille: number; // px
  ordre: BlocTicket[];
  masques: BlocTicket[]; // blocs non imprimés (jamais les obligatoires, sauf ticket sans prix)
  detailLigne: boolean; // quantité × prix sous chaque article
  tailleBarres?: "petit" | "moyen" | "grand"; // largeur du dessin : 25, 38 ou 50 mm
  dessinBarres?: boolean; // dessin du code-barres (EAN 13) sous chaque article
  remisesEnAvant?: boolean; // prix d'origine barré et remise sur sa propre ligne
  sansPrix: boolean; // ticket cadeau : ni prix ni total (n'est pas un justificatif)
  totalGrand: boolean;
  separateur: "tirets" | "plein" | "aucun" | "double" | "points" | "etoiles";
  enteteStyle?: "normal" | "grand" | "inverse"; // nom de l'enseigne : normal, en grand, ou blanc sur fond noir
  totalCadre?: boolean; // total encadré
  alignEntete: "centre" | "gauche";
  titre: string;
};

const base: Omit<MiseTicket, "id" | "nom"> = { largeur: 0, police: "mono", taille: 12, ordre: ORDRE_TICKET, masques: ["titre"], detailLigne: true, sansPrix: false, totalGrand: false, separateur: "tirets", alignEntete: "centre", titre: "" };

export const LARGEUR_BARRES_MM = { petit: 25, moyen: 38, grand: 50 } as const;

export const MISES_FOURNIES: MiseTicket[] = [
  { ...base, id: "classique", nom: "Classique (actuel)", fourni: true },
  { ...base, id: "compact", nom: "Compact", fourni: true, taille: 11, detailLigne: false, masques: ["titre", "logo", "points"], separateur: "plein" },
  { ...base, id: "detaille", nom: "Détaillé avec TVA", fourni: true, police: "sans", taille: 12, totalGrand: true },
  { ...base, id: "restaurant", nom: "Restaurant (table, couverts)", fourni: true, police: "sans", totalGrand: true, ordre: ["logo", "entete", "coordonnees", "titre", "infos", "numero", "date", "vendeur", "client", "lignes", "total", "reglements", "tva", "points", "pied", "empreinte"] },
  { ...base, id: "promo", nom: "Avec remises et prix barrés", fourni: true, police: "sans", totalGrand: true, remisesEnAvant: true },
  { ...base, id: "elegant", nom: "Élégant", fourni: true, police: "sans", enteteStyle: "grand", separateur: "double", totalCadre: true, totalGrand: true, titre: "TICKET DE CAISSE", masques: [] },
  { ...base, id: "boutique", nom: "Boutique (enseigne en noir)", fourni: true, tailleBarres: "moyen", police: "sans", enteteStyle: "inverse", separateur: "points", totalGrand: true, remisesEnAvant: true, dessinBarres: true },
  { ...base, id: "epure", nom: "Épuré", fourni: true, police: "sans", separateur: "aucun", taille: 11, masques: ["titre", "logo", "points", "empreinte"], detailLigne: true, totalGrand: true },
  { ...base, id: "gala", nom: "Gala (étoiles)", fourni: true, enteteStyle: "grand", separateur: "etoiles", totalCadre: true, titre: "MERCI !", masques: [] },
  { ...base, id: "codebarres", nom: "Avec code-barres (dessin)", fourni: true, dessinBarres: true },
  { ...base, id: "cadeau", nom: "Ticket cadeau (sans prix)", fourni: true, sansPrix: true, titre: "TICKET CADEAU", masques: ["reglements", "points", "tva", "empreinte"] },
];

export function misesDe(company: Record<string, unknown> | undefined): MiseTicket[] {
  const perso = Array.isArray(company?.ticketMises) ? (company!.ticketMises as unknown[]).map(lireMise).filter((m): m is MiseTicket => !!m) : [];
  return [...MISES_FOURNIES, ...perso];
}
export const miseDefaut = (company: Record<string, unknown> | undefined) => (typeof company?.ticketMise === "string" ? company.ticketMise : "classique");
export function miseChoisie(company: Record<string, unknown> | undefined, id?: string): MiseTicket {
  const tous = misesDe(company);
  return tous.find((m) => m.id === id) ?? tous.find((m) => m.id === miseDefaut(company)) ?? MISES_FOURNIES[0];
}
export const blocVisible = (m: MiseTicket, k: BlocTicket) => {
  const b = BLOCS_TICKET.find((x) => x.key === k);
  if (b?.obligatoire && !(m.sansPrix && (k === "total"))) return true;
  return !m.masques.includes(k);
};

export function lireMise(x: unknown): MiseTicket | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Partial<MiseTicket>;
  if (!o.id || !o.nom) return null;
  const ordre = Array.isArray(o.ordre) ? [...o.ordre.filter((k): k is BlocTicket => ORDRE_TICKET.includes(k as BlocTicket)), ...ORDRE_TICKET.filter((k) => !o.ordre!.includes(k))].filter((k, i, a) => a.indexOf(k) === i) : ORDRE_TICKET;
  return {
    id: String(o.id).slice(0, 40), nom: String(o.nom).slice(0, 60),
    largeur: o.largeur === 58 || o.largeur === 80 ? o.largeur : 0,
    police: o.police === "sans" ? "sans" : "mono",
    taille: Math.min(16, Math.max(9, Math.round(Number(o.taille) || 12))),
    ordre,
    masques: Array.isArray(o.masques) ? o.masques.filter((k): k is BlocTicket => ORDRE_TICKET.includes(k as BlocTicket)) : [],
    detailLigne: o.detailLigne !== false, remisesEnAvant: !!o.remisesEnAvant, dessinBarres: !!o.dessinBarres, tailleBarres: o.tailleBarres === "petit" || o.tailleBarres === "moyen" ? o.tailleBarres : "grand", sansPrix: !!o.sansPrix, totalGrand: !!o.totalGrand,
    separateur: (["plein", "aucun", "double", "points", "etoiles"] as const).find((x) => x === o.separateur) ?? "tirets",
    enteteStyle: o.enteteStyle === "grand" || o.enteteStyle === "inverse" ? o.enteteStyle : "normal", totalCadre: !!o.totalCadre,
    alignEntete: o.alignEntete === "gauche" ? "gauche" : "centre",
    titre: typeof o.titre === "string" ? o.titre.slice(0, 40) : "",
  };
}

/** Données d'un ticket, prêtes à mettre en page (vente réelle ou exemple). */
export type TicketData = {
  header: string; shopLines: string[]; logoUrl: string | null; numero: number | string; /** n° global du ticket (code-barres) : absent pour un ticket fait hors connexion. */ numeroCode?: number; date: string;
  vendeur?: string; client?: string; infos: string[];
  /** remiseCents : remise manuelle ; promos : promotions appliquées (en plus de remiseCents). */
  duplicata?: string;
  lignes: { label: string; qte: number; puCents: number; remiseCents: number; totalCents: number; note?: string | null; code?: string; barres?: string; garantie?: string; promos?: { nom: string; cents: number }[] }[];
  /** Promotions (Paramètres › Commercial › Promotions) : nom sous l'article, total des économies. */
  promoDetail?: boolean; promoEconomie?: boolean;
  totalCents: number; /** Arrondi des espèces (centimes, + ou −) : le total reste exact. */ arrondiCents?: number; reglements: { label: string; montantCents: number }[]; points?: string;
  tva: { taux: string; ht: number; tva: number }[]; pied: string; empreinte: string; /** Conditions de garantie, en pied. */ conditions?: string[];
  options: { showVatDetail: boolean; showSeller: boolean; showHash: boolean; showCustomer: boolean; showLogo: boolean };
};
