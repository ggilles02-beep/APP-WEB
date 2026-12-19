// Modèles de périphériques proposés dans la fiche caisse (GYL 11 déc.) : imprimantes ticket, imprimantes A4, balances, afficheurs.
// Liens vers les pages officielles des fabricants (support, pilotes ou documentation), vérifiés le 11 déc. 2026.
// Un navigateur n'installe pas de pilote : le lien mène au fabricant, la connexion conseillée dit comment brancher.

export type TypeModele = "imprimante" | "a4" | "balance" | "afficheur";
export type ModelePeripherique = {
  id: string;
  type: TypeModele;
  marque: string;
  modele: string;
  /** Langage ou protocole de commande (ESC/POS, StarPRNT, Dialog 06…). */
  protocole: string;
  /** Branchements possibles. */
  connexions: string;
  /** Lien officiel : pilotes, support ou documentation du fabricant. */
  pilote: string;
  /** Réglages proposés à la sélection du modèle (ex. largeur du papier). */
  defauts?: Record<string, string>;
  perso?: boolean;
};

export const TYPES_MODELES: Record<TypeModele, string> = { imprimante: "Imprimante ticket", a4: "Imprimante A4", balance: "Balance", afficheur: "Afficheur client" };

export const CATALOGUE: ModelePeripherique[] = [
  // Imprimantes ticket
  { id: "epson-tm-t20iii", type: "imprimante", marque: "Epson", modele: "TM-T20III", protocole: "ESC/POS", connexions: "USB, série, Ethernet", pilote: "https://www.epson.eu/support/sc/tm-t20iii/s/s3063", defauts: { largeur: "80", charset: "pc858" } },
  { id: "epson-tm-m30iii", type: "imprimante", marque: "Epson", modele: "TM-m30III", protocole: "ESC/POS", connexions: "USB, Ethernet, Wi-Fi, Bluetooth", pilote: "https://www.epson.eu/support/sc/tm-m30iii/s/s3018", defauts: { largeur: "80", charset: "pc858" } },
  { id: "star-tsp143iv", type: "imprimante", marque: "Star Micronics", modele: "TSP143IV", protocole: "StarPRNT (pilote du fabricant conseillé)", connexions: "USB, Ethernet", pilote: "https://starmicronics.com/product/tsp143iv-thermal-receipt-printer/", defauts: { largeur: "80", connexion: "systeme" } },
  { id: "star-mcprint3", type: "imprimante", marque: "Star Micronics", modele: "mC-Print3", protocole: "StarPRNT (pilote du fabricant conseillé)", connexions: "USB, Ethernet, Bluetooth", pilote: "https://star-m.jp/eng/products/s_print/mcprint3/index.html", defauts: { largeur: "80", connexion: "systeme" } },
  { id: "bixolon-srp-350iii", type: "imprimante", marque: "Bixolon", modele: "SRP-350III", protocole: "ESC/POS (compatible)", connexions: "USB, série, Ethernet", pilote: "https://docs.bixolon.com/", defauts: { largeur: "80", charset: "pc858" } },
  { id: "citizen-ct-s310ii", type: "imprimante", marque: "Citizen", modele: "CT-S310II", protocole: "ESC/POS (compatible)", connexions: "USB, série, Ethernet", pilote: "https://www.citizen-systems.com/resource/support/generated/printer/ct-s310ii/datasheet-ct-s310ii-en_us.pdf", defauts: { largeur: "80", charset: "pc858" } },
  // Imprimantes A4 (pilote du système)
  { id: "hp-a4", type: "a4", marque: "HP", modele: "LaserJet / OfficeJet (toutes)", protocole: "Pilote du système (PCL, PostScript)", connexions: "USB, réseau, Wi-Fi", pilote: "https://support.hp.com/drivers" },
  { id: "brother-hl-l2350dw", type: "a4", marque: "Brother", modele: "HL-L2350DW", protocole: "Pilote du système", connexions: "USB, Wi-Fi", pilote: "https://www.brother-usa.com/support/hll2350dw" },
  { id: "epson-wf-c4810", type: "a4", marque: "Epson", modele: "WorkForce Pro WF-C4810", protocole: "Pilote du système", connexions: "USB, Ethernet, Wi-Fi", pilote: "https://www.epson.eu/support/sc/epson-workforce-pro-wf-c4810dtwf/s/s2147" },
  // Balances
  { id: "mt-ariva-s", type: "balance", marque: "Mettler Toledo", modele: "Ariva-S", protocole: "Dialog 06 / 8217 (selon réglage)", connexions: "Série RS-232, USB", pilote: "https://mt.com/dam/000ret/2024/Mettler%20Toledo%20OPOS%20user%20and%20installation%20manual%201.pdf", defauts: { protocole: "Dialog 06" } },
  { id: "mt-ariva-s-mini", type: "balance", marque: "Mettler Toledo", modele: "Ariva-S Mini", protocole: "Dialog 06 / 8217 (selon réglage)", connexions: "Série RS-232, USB", pilote: "https://www.mt.com/sg/en/home/products/retail-weighing-scales/checkout-scales/ariva_family/Ariva-S-Mini.html", defauts: { protocole: "Dialog 06" } },
  // Afficheurs client
  { id: "epson-dm-d30", type: "afficheur", marque: "Epson", modele: "DM-D30", protocole: "ESC/POS afficheur", connexions: "USB (avec ou via imprimante Epson)", pilote: "https://download4.epson.biz/sec_pubs/bs/pdf/DM-D30_trg_en_revL.pdf", defauts: { type: "serie" } },
  { id: "epson-dm-d110", type: "afficheur", marque: "Epson", modele: "DM-D110", protocole: "ESC/POS afficheur", connexions: "USB, série", pilote: "https://epson.com/Support/Point-of-Sale/Display-Modules/Epson-DM-D110-Series/s/SPT_B133101", defauts: { type: "serie" } },
  { id: "bixolon-bcd-1100", type: "afficheur", marque: "Bixolon", modele: "BCD-1100", protocole: "Commandes compatibles Epson / CD5220", connexions: "USB, série", pilote: "https://www.bixolon.com/_upload/manual/Manual_BCD-1100_user_english_Rev_1_02%5B0%5D.pdf", defauts: { type: "serie" } },
];

/** Modèles personnels ajoutés par le gérant (company.modelesPeripheriques). */
export function modelesPerso(company: Record<string, unknown> | undefined): ModelePeripherique[] {
  const l = company?.modelesPeripheriques;
  return (Array.isArray(l) ? l : []).flatMap((x): ModelePeripherique[] => {
    const o = (x ?? {}) as Record<string, unknown>;
    const type = String(o.type) as TypeModele;
    if (!(type in TYPES_MODELES) || !o.id || !o.modele) return [];
    return [{ id: String(o.id), type, marque: String(o.marque ?? ""), modele: String(o.modele), protocole: String(o.protocole ?? ""), connexions: String(o.connexions ?? ""), pilote: String(o.pilote ?? ""), perso: true }];
  });
}

export const lienSur = (u: string) => (/^https:\/\/[^\s"'<>]+$/.test(u) ? u : "");
