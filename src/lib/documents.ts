// Modèles de documents (Paramètres › Documents) : modèles fournis par nature de pièce,
// que l'entreprise duplique et personnalise (papier, police, couleurs, logo, colonnes, textes, langue).
// Module sans accès serveur : utilisé par l'éditeur (aperçu en direct) et par les pages d'impression.
import { TYPES, type TypeDoc } from "./negoce";

export type NatureDoc = TypeDoc | "achat_commande" | "reception" | "transfert" | "transfert_facture" | "annonce" | "achat_facture" | "achat_avoir" | "achat_retour";
export const NATURES_DOC: { key: NatureDoc; label: string; groupe: "Vente négoce" | "Achat" | "Stock"; prix: boolean }[] = [
  ...(Object.keys(TYPES) as TypeDoc[]).map((k) => ({ key: k as NatureDoc, label: TYPES[k].label, groupe: "Vente négoce" as const, prix: !["preparation", "livraison", "retour"].includes(k) })),
  { key: "achat_commande", label: "Bon de commande fournisseur", groupe: "Achat", prix: true },
  { key: "annonce", label: "Annonce de livraison", groupe: "Achat", prix: true },
  { key: "reception", label: "Bon de réception", groupe: "Achat", prix: true },
  { key: "achat_facture", label: "Facture fournisseur", groupe: "Achat", prix: true },
  { key: "achat_retour", label: "Retour fournisseur", groupe: "Achat", prix: true },
  { key: "achat_avoir", label: "Avoir fournisseur", groupe: "Achat", prix: true },
  { key: "transfert", label: "Bon de transfert", groupe: "Stock", prix: true },
  { key: "transfert_facture", label: "Facture de transfert", groupe: "Stock", prix: true },
];
export const natureDoc = (k: string) => NATURES_DOC.find((n) => n.key === k);

export type ColKey = "code" | "ref" | "designation" | "qte" | "pu" | "remise" | "tva" | "ht" | "ttc";
export type Colonne = { key: ColKey; label: string; visible: boolean };
export type Langue = "fr" | "en" | "es";

export type DocConfig = {
  papier: "A4" | "A5" | "Letter";
  orientation: "portrait" | "paysage";
  marges: number; // mm
  police: string;
  taille: number; // px
  couleur: string; // couleur principale (titres, bandeaux)
  couleurTexte: string;
  style: "classique" | "moderne" | "encadre";
  langue: Langue;
  logo: { afficher: boolean; position: "gauche" | "centre" | "droite"; hauteur: number };
  emetteur: { afficher: boolean; adresse: boolean; telephone: boolean; siret: boolean; tva: boolean; texte: string };
  destinataire: "gauche" | "droite";
  titre: string;
  intro: string;
  colonnes: Colonne[];
  totaux: { detailTva: boolean; ht: boolean; tva: boolean; ttc: boolean };
  conditions: string;
  mentions: string;
  pied: string;
  signature: boolean;
  numeroPage: boolean;
  /** Conditions de garantie imprimées dans un bloc encadré sous les totaux (au lieu de la petite mention du pied). */
  garantieBloc?: boolean;
  /** Informations affichées (GYL 10 déc.) ; absent = affiché. */
  afficher?: Partial<Record<InfoDoc, boolean>>;
  /** Ordre des blocs sous l'en-tête (glisser-déposer dans l'éditeur). */
  ordre?: BlocDoc[];
  /** En-tête en placement libre : logo, coordonnées, titre et destinataire déplacés à la souris (mm). */
  entete?: { libre: boolean; hauteur: number; pos: Partial<Record<BlocEntete, { x: number; y: number; w: number }>> };
};
export type InfoDoc = "titre" | "date" | "echeance" | "reference" | "codeClient" | "titreDest" | "adresseDest" | "notes";
export const INFOS_DOC: { key: InfoDoc; label: string }[] = [
  { key: "titre", label: "Titre et numéro" }, { key: "date", label: "Date" }, { key: "echeance", label: "Échéance / validité" },
  { key: "reference", label: "Votre référence" }, { key: "titreDest", label: "Mention Client / Fournisseur" }, { key: "codeClient", label: "Code client" },
  { key: "adresseDest", label: "Adresse du destinataire" }, { key: "notes", label: "Notes de la pièce (remise, port, remarque…)" },
];
export type BlocDoc = "intro" | "lignes" | "totaux" | "notes" | "conditions" | "signature" | "mentions";
export const BLOCS_DOC: { key: BlocDoc; label: string }[] = [
  { key: "intro", label: "Texte d'introduction" }, { key: "lignes", label: "Tableau des lignes" }, { key: "totaux", label: "Totaux et TVA" },
  { key: "notes", label: "Notes de la pièce" }, { key: "conditions", label: "Conditions" }, { key: "signature", label: "Cadre de signature" }, { key: "mentions", label: "Mentions légales" },
];
export const ORDRE_DEFAUT: BlocDoc[] = BLOCS_DOC.map((b) => b.key);
export type BlocEntete = "logo" | "emetteur" | "infos" | "dest";
export const BLOCS_ENTETE: { key: BlocEntete; label: string }[] = [
  { key: "logo", label: "Logo" }, { key: "emetteur", label: "Coordonnées de l'entreprise" }, { key: "infos", label: "Titre, date, référence" }, { key: "dest", label: "Destinataire" },
];
/** Positions de départ de l'en-tête libre (mm, dans la zone utile de la page). */
export function enteteDepart(c: DocConfig): NonNullable<DocConfig["entete"]> {
  const L = largeurPage(c) - 2 * c.marges;
  const g = c.destinataire === "gauche";
  return { libre: true, hauteur: 72, pos: {
    logo: { x: c.logo.position === "droite" ? L - 55 : c.logo.position === "centre" ? (L - 55) / 2 : 0, y: 0, w: 55 },
    emetteur: { x: c.logo.position === "droite" ? 0 : L - 70, y: 0, w: 70 },
    infos: { x: g ? L * 0.55 : 0, y: 32, w: L * 0.45 },
    dest: { x: g ? 0 : L * 0.55, y: 32, w: L * 0.45 },
  } };
}
export const infoVisible = (c: DocConfig, k: InfoDoc) => c.afficher?.[k] !== false;

export type DocModele = { id: string; nature: NatureDoc; nom: string; fourni?: boolean; config: DocConfig };
export type DocsReglages = { modeles: DocModele[]; defauts: Partial<Record<NatureDoc, string>> };

export const POLICES = ["Inter", "Arial", "Helvetica", "Verdana", "Georgia", "Times New Roman", "Courier New"];

/** Champs que l'on peut insérer dans les textes libres (titre, introduction, conditions, mentions, pied). */
export const CHAMPS: { code: string; label: string }[] = [
  { code: "{numero}", label: "Numéro de la pièce" },
  { code: "{date}", label: "Date" },
  { code: "{echeance}", label: "Échéance / validité" },
  { code: "{client}", label: "Nom du client ou fournisseur" },
  { code: "{code_client}", label: "Code client" },
  { code: "{reference}", label: "Votre référence" },
  { code: "{total_ht}", label: "Total HT" },
  { code: "{total_ttc}", label: "Total TTC" },
  { code: "{societe}", label: "Nom de l'entreprise" },
  { code: "{siret}", label: "SIRET" },
  { code: "{tva_intra}", label: "N° TVA intracommunautaire" },
  { code: "{telephone}", label: "Téléphone de l'entreprise" },
];

const LIB: Record<string, Record<Langue, string>> = {
  code: { fr: "Code", en: "Code", es: "Código" },
  ref: { fr: "Réf. fournisseur", en: "Supplier ref.", es: "Ref. proveedor" },
  designation: { fr: "Désignation", en: "Description", es: "Descripción" },
  qte: { fr: "Quantité", en: "Quantity", es: "Cantidad" },
  pu: { fr: "PU HT", en: "Unit price", es: "Precio unit." },
  remise: { fr: "Remise", en: "Discount", es: "Descuento" },
  tva: { fr: "TVA", en: "VAT", es: "IVA" },
  ht: { fr: "Montant HT", en: "Amount excl. VAT", es: "Importe sin IVA" },
  ttc: { fr: "Montant TTC", en: "Amount incl. VAT", es: "Importe con IVA" },
  date: { fr: "Date", en: "Date", es: "Fecha" },
  echeance: { fr: "Échéance", en: "Due date", es: "Vencimiento" },
  reference: { fr: "Votre référence", en: "Your reference", es: "Su referencia" },
  codeClient: { fr: "Code client", en: "Customer code", es: "Código cliente" },
  totalHt: { fr: "Total HT", en: "Total excl. VAT", es: "Total sin IVA" },
  totalTva: { fr: "TVA", en: "VAT", es: "IVA" },
  totalTtc: { fr: "Total TTC", en: "Total incl. VAT", es: "Total con IVA" },
  taux: { fr: "Taux TVA", en: "VAT rate", es: "Tipo IVA" },
  base: { fr: "Base HT", en: "Net amount", es: "Base imponible" },
  signature: { fr: "Date, nom et signature", en: "Date, name and signature", es: "Fecha, nombre y firma" },
  page: { fr: "Page", en: "Page", es: "Página" },
};
export const lib = (k: keyof typeof LIB, l: Langue) => LIB[k][l];

const TITRES: Record<NatureDoc, Record<Langue, string>> = {
  devis: { fr: "Devis", en: "Quotation", es: "Presupuesto" },
  proforma: { fr: "Facture proforma", en: "Proforma invoice", es: "Factura proforma" },
  commande: { fr: "Commande", en: "Order confirmation", es: "Pedido" },
  preparation: { fr: "Bon de préparation", en: "Picking list", es: "Hoja de preparación" },
  livraison: { fr: "Bon de livraison", en: "Delivery note", es: "Albarán de entrega" },
  facture: { fr: "Facture", en: "Invoice", es: "Factura" },
  acompte: { fr: "Facture d'acompte", en: "Deposit invoice", es: "Factura de anticipo" },
  retour: { fr: "Bon de retour", en: "Return note", es: "Albarán de devolución" },
  avoir: { fr: "Avoir", en: "Credit note", es: "Nota de crédito" },
  avoir_stock: { fr: "Avoir", en: "Credit note", es: "Nota de crédito" },
  achat_retour: { fr: "Bon de retour fournisseur", en: "Supplier return note", es: "Albarán de devolución a proveedor" },
  achat_avoir: { fr: "Avoir fournisseur", en: "Supplier credit note", es: "Nota de crédito de proveedor" },
  achat_commande: { fr: "Bon de commande", en: "Purchase order", es: "Orden de compra" },
  reception: { fr: "Bon de réception", en: "Goods received note", es: "Albarán de recepción" },
  annonce: { fr: "Annonce de livraison", en: "Advance shipping notice", es: "Aviso de envío" },
  achat_facture: { fr: "Facture fournisseur", en: "Supplier invoice", es: "Factura de proveedor" },
  transfert: { fr: "Bon de transfert", en: "Transfer note", es: "Albarán de traspaso" },
  transfert_facture: { fr: "Facture de transfert", en: "Transfer invoice", es: "Factura de traspaso" },
};

const MENTIONS: Partial<Record<NatureDoc, string>> = {
  facture: "En cas de retard de paiement : pénalités au taux légal en vigueur et indemnité forfaitaire de 40 € pour frais de recouvrement. Pas d'escompte pour paiement anticipé.",
  acompte: "Acompte à déduire de la facture finale. En cas de retard de paiement : pénalités au taux légal et indemnité forfaitaire de 40 €.",
  proforma: "Facture proforma : document sans valeur comptable, établi avant la facture définitive.",
  avoir: "Avoir à déduire de vos prochains règlements ou remboursé.",
  avoir_stock: "Avoir pour marchandise retournée, à déduire de vos prochains règlements ou remboursé.",
  devis: "Devis valable jusqu'au {echeance}. Bon pour accord : date, signature et cachet.",
};
const CONDITIONS: Partial<Record<NatureDoc, string>> = {
  facture: "Paiement à réception, au plus tard le {echeance}.",
  acompte: "Paiement à réception.",
  achat_commande: "Merci de rappeler le numéro {numero} sur votre bon de livraison et votre facture.",
  transfert_facture: "Facturation interne entre établissements, au prix de cession.",
};

const SANS_TVA: NatureDoc[] = ["achat_commande", "reception", "transfert", "annonce"];

export function colonnesPar(nature: NatureDoc, l: Langue = "fr"): Colonne[] {
  const prix = natureDoc(nature)?.prix ?? true;
  const achat = nature === "achat_commande" || nature === "reception" || nature === "transfert" || nature === "annonce" || nature === "achat_facture";
  const c = (key: ColKey, visible: boolean): Colonne => ({ key, label: lib(key, l), visible });
  return [c("code", true), c("ref", achat), c("designation", true), c("qte", true), c("pu", prix), c("remise", prix && !achat), c("tva", prix && (!achat || nature === "achat_facture")), c("ht", prix), c("ttc", false)];
}

export function configParDefaut(nature: NatureDoc, style: DocConfig["style"] = "classique"): DocConfig {
  const prix = natureDoc(nature)?.prix ?? true;
  return {
    papier: "A4", orientation: "portrait", marges: 15, police: style === "moderne" ? "Inter" : "Arial", taille: 12,
    couleur: style === "moderne" ? "#0c3558" : "#111111", couleurTexte: "#111111", style, langue: "fr",
    logo: { afficher: true, position: "gauche", hauteur: 60 },
    emetteur: { afficher: true, adresse: true, telephone: true, siret: true, tva: true, texte: "" },
    destinataire: "droite",
    titre: `${TITRES[nature].fr} {numero}`,
    intro: "",
    colonnes: colonnesPar(nature),
    totaux: { detailTva: prix && !SANS_TVA.includes(nature), ht: prix, tva: prix && !SANS_TVA.includes(nature), ttc: prix && !SANS_TVA.includes(nature) },
    conditions: CONDITIONS[nature] ?? "",
    mentions: MENTIONS[nature] ?? "",
    pied: "{societe} · SIRET {siret} · TVA {tva_intra}",
    signature: nature === "livraison" || nature === "devis" || nature === "reception" || nature === "transfert",
    numeroPage: false,
  };
}

/** Modèles fournis : « Standard » (classique) et « Moderne » (bandeau de couleur), pour chaque nature. */
export function modelesFournis(nature: NatureDoc): DocModele[] {
  return [
    { id: `std-${nature}`, nature, nom: "Standard", fourni: true, config: configParDefaut(nature, "classique") },
    { id: `mod-${nature}`, nature, nom: "Moderne", fourni: true, config: configParDefaut(nature, "moderne") },
    { id: `enc-${nature}`, nature, nom: "Encadré", fourni: true, config: configParDefaut(nature, "encadre") },
    { id: `cmp-${nature}`, nature, nom: "Compact", fourni: true, config: { ...configParDefaut(nature, "classique"), marges: 10, taille: 10, police: "Helvetica", couleur: "#334155", logo: { afficher: true, position: "gauche", hauteur: 40 } } },
    { id: `ele-${nature}`, nature, nom: "Élégant", fourni: true, config: { ...configParDefaut(nature, "encadre"), police: "Georgia", couleur: "#7a1f2b", couleurTexte: "#1f1f1f", logo: { afficher: true, position: "centre", hauteur: 70 } } },
    { id: `cen-${nature}`, nature, nom: "Destinataire à gauche", fourni: true, config: { ...configParDefaut(nature, "moderne"), couleur: "#0f766e", destinataire: "gauche", logo: { afficher: true, position: "droite", hauteur: 60 } } },
    ...(nature === "facture" || nature === "livraison" ? [{ id: `gar-${nature}`, nature, nom: "Avec conditions de garantie", fourni: true, config: { ...configParDefaut(nature, "classique"), garantieBloc: true } } as DocModele] : []),
    { id: `min-${nature}`, nature, nom: "Épuré", fourni: true, config: { ...configParDefaut(nature, "classique"), police: "Verdana", taille: 11, couleur: "#6b7280", afficher: { codeClient: false, titreDest: false }, ordre: ["intro", "lignes", "totaux", "conditions", "notes", "signature", "mentions"] } },
  ];
}

export function reglagesDocs(company: Record<string, unknown> | undefined): DocsReglages {
  const r = (company?.documents ?? {}) as Partial<DocsReglages>;
  return { modeles: Array.isArray(r.modeles) ? r.modeles : [], defauts: r.defauts ?? {} };
}
export function modelesDe(r: DocsReglages, nature: NatureDoc): DocModele[] {
  return [...modelesFournis(nature), ...r.modeles.filter((m) => m.nature === nature)];
}
/** Modèle à utiliser : celui demandé, sinon le modèle par défaut de la nature, sinon « Standard ». */
export function modeleChoisi(r: DocsReglages, nature: NatureDoc, id?: string): DocModele {
  const tous = modelesDe(r, nature);
  return tous.find((m) => m.id === id) ?? tous.find((m) => m.id === r.defauts[nature]) ?? tous[0];
}

// ---------- Données d'une pièce, prêtes à mettre en page ----------
export type DocLigne = { code?: string; ref?: string; designation: string; qte: number; puCents?: number | null; remisePct?: number; tvaRate?: number; htCents?: number; ttcCents?: number };
export type DocData = {
  nature: NatureDoc;
  numero: string;
  date: string; // jj/mm/aaaa
  echeance?: string;
  reference?: string;
  emetteur: { nom: string; adresse: string[]; telephone?: string; siret?: string; tva?: string };
  destinataire: { titre?: string; nom: string; code?: string; adresse: string[] };
  lignes: DocLigne[];
  totaux?: { htCents: number; tvaCents: number; ttcCents: number; parTaux: { taux: number; baseCents: number; tvaCents: number }[] };
  notes: string[];
  /** Mentions de bas de page (conditions de garantie…), au-dessus du pied du modèle. */
  mentions?: string[];
};

const eur = (c: number, l: Langue) => (c / 100).toLocaleString(l === "en" ? "en-GB" : l === "es" ? "es-ES" : "fr-FR", { style: "currency", currency: "EUR" });
export const montant = eur;

export function remplir(t: string, d: DocData, l: Langue): string {
  const v: Record<string, string> = {
    "{numero}": d.numero, "{date}": d.date, "{echeance}": d.echeance ?? "", "{client}": d.destinataire.nom, "{code_client}": d.destinataire.code ?? "",
    "{reference}": d.reference ?? "", "{total_ht}": d.totaux ? eur(d.totaux.htCents, l) : "", "{total_ttc}": d.totaux ? eur(d.totaux.ttcCents, l) : "",
    "{societe}": d.emetteur.nom, "{siret}": d.emetteur.siret ?? "", "{tva_intra}": d.emetteur.tva ?? "", "{telephone}": d.emetteur.telephone ?? "",
  };
  // Dans une ligne « a · b · c », un morceau dont le champ est vide disparaît (ex. « SIRET » sans numéro).
  return t.split("\n").map((ligne) => {
    const morceaux = ligne.split("·").map((m) => ({ brut: m, vide: /\{[a-z_]+\}/.test(m) && m.replace(/\{[a-z_]+\}/g, (c) => v[c] ?? c).replace(/\b(SIRET|TVA|Tél\.?)\b/g, "").trim() === "" }));
    return morceaux.filter((m) => !m.vide || morceaux.length === 1).map((m) => m.brut.replace(/\{[a-z_]+\}/g, (c) => v[c] ?? c).trim()).filter(Boolean).join(" · ");
  }).join("\n");
}

/** Pièce d'exemple pour l'aperçu de l'éditeur. */
export function exemple(nature: NatureDoc, emetteur: DocData["emetteur"]): DocData {
  const lignes: DocLigne[] = [
    { code: "1001", ref: "F-778", designation: "Article de démonstration A", qte: 2, puCents: 1250, remisePct: 0, tvaRate: 2000 },
    { code: "1002", ref: "F-779", designation: "Article de démonstration B", qte: 1, puCents: 4990, remisePct: 10, tvaRate: 2000 },
    { code: "2001", ref: "F-120", designation: "Article de démonstration C", qte: 6, puCents: 320, remisePct: 0, tvaRate: 550 },
  ].map((x) => { const ht = Math.round(x.qte * x.puCents * (1 - x.remisePct / 100)); return { ...x, htCents: ht, ttcCents: Math.round(ht * (1 + x.tvaRate / 10000)) }; });
  const par = new Map<number, number>();
  for (const x of lignes) par.set(x.tvaRate!, (par.get(x.tvaRate!) ?? 0) + x.htCents!);
  const parTaux = [...par.entries()].map(([taux, base]) => ({ taux, baseCents: base, tvaCents: Math.round((base * taux) / 10000) }));
  const ht = parTaux.reduce((s, x) => s + x.baseCents, 0), tva = parTaux.reduce((s, x) => s + x.tvaCents, 0);
  const achat = nature === "achat_commande" || nature === "reception";
  return {
    nature, numero: `${nature === "achat_commande" ? "C" : nature === "reception" ? "R" : nature === "transfert" ? "TR" : nature === "transfert_facture" ? "FT" : nature === "annonce" ? "AL" : nature === "achat_facture" ? "FF" : TYPES[nature as TypeDoc]?.prefixe ?? ""}00042`, date: "08/12/2026", echeance: "07/01/2027", reference: "REF-CLIENT-12",
    emetteur,
    destinataire: achat ? { nom: "Fournisseur exemple", adresse: ["12 rue des Artisans", "69000 Lyon"] } : { nom: "Client exemple SARL", code: "C0012", adresse: ["5 avenue du Port", "13002 Marseille"] },
    lignes, totaux: { htCents: ht, tvaCents: tva, ttcCents: ht + tva, parTaux }, notes: [],
  };
}

/** Taille de page CSS (@page) d'un modèle. */
export function taillePage(c: DocConfig) {
  const base = c.papier === "A5" ? "A5" : c.papier === "Letter" ? "letter" : "A4";
  return `${base} ${c.orientation === "paysage" ? "landscape" : "portrait"}`;
}
export function largeurPage(c: DocConfig) {
  const [w, h] = c.papier === "A5" ? [148, 210] : c.papier === "Letter" ? [216, 279] : [210, 297];
  return c.orientation === "paysage" ? h : w;
}

/** Nettoie une configuration reçue d'un formulaire (valeurs bornées, champs manquants complétés). */
export function configPropre(nature: NatureDoc, x: Partial<DocConfig>): DocConfig {
  const d = configParDefaut(nature);
  const txt = (v: unknown, def: string, max = 2000) => (typeof v === "string" ? v.slice(0, max) : def);
  const coul = (v: unknown, def: string) => (typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : def);
  const bool = (v: unknown, def: boolean) => (typeof v === "boolean" ? v : def);
  const num = (v: unknown, min: number, max: number, def: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : def; };
  const un = <T extends string>(v: unknown, ok: readonly T[], def: T): T => (ok.includes(v as T) ? (v as T) : def);
  const cols = Array.isArray(x.colonnes) ? x.colonnes : d.colonnes;
  return {
    papier: un(x.papier, ["A4", "A5", "Letter"] as const, d.papier),
    orientation: un(x.orientation, ["portrait", "paysage"] as const, d.orientation),
    marges: num(x.marges, 5, 30, d.marges),
    police: POLICES.includes(String(x.police)) ? String(x.police) : d.police,
    taille: num(x.taille, 9, 16, d.taille),
    couleur: coul(x.couleur, d.couleur),
    couleurTexte: coul(x.couleurTexte, d.couleurTexte),
    style: un(x.style, ["classique", "moderne", "encadre"] as const, d.style),
    langue: un(x.langue, ["fr", "en", "es"] as const, d.langue),
    logo: { afficher: bool(x.logo?.afficher, true), position: un(x.logo?.position, ["gauche", "centre", "droite"] as const, "gauche"), hauteur: num(x.logo?.hauteur, 20, 160, 60) },
    emetteur: {
      afficher: bool(x.emetteur?.afficher, true), adresse: bool(x.emetteur?.adresse, true), telephone: bool(x.emetteur?.telephone, true),
      siret: bool(x.emetteur?.siret, true), tva: bool(x.emetteur?.tva, true), texte: txt(x.emetteur?.texte, "", 500),
    },
    destinataire: un(x.destinataire, ["gauche", "droite"] as const, "droite"),
    titre: txt(x.titre, d.titre, 120),
    intro: txt(x.intro, ""),
    colonnes: d.colonnes.map((c) => { const y = cols.find((k) => k?.key === c.key); return { key: c.key, label: txt(y?.label, c.label, 40) || c.label, visible: bool(y?.visible, c.visible) }; })
      .sort((a, b) => cols.findIndex((k) => k?.key === a.key) - cols.findIndex((k) => k?.key === b.key)),
    totaux: { detailTva: bool(x.totaux?.detailTva, d.totaux.detailTva), ht: bool(x.totaux?.ht, d.totaux.ht), tva: bool(x.totaux?.tva, d.totaux.tva), ttc: bool(x.totaux?.ttc, d.totaux.ttc) },
    conditions: txt(x.conditions, d.conditions),
    mentions: txt(x.mentions, d.mentions),
    pied: txt(x.pied, d.pied, 500),
    signature: bool(x.signature, d.signature),
    numeroPage: bool(x.numeroPage, false),
    ...(x.afficher && typeof x.afficher === "object" ? { afficher: Object.fromEntries(INFOS_DOC.filter((i) => typeof x.afficher![i.key] === "boolean").map((i) => [i.key, x.afficher![i.key]])) } : {}),
    ...(Array.isArray(x.ordre) ? { ordre: [...x.ordre.filter((b): b is BlocDoc => ORDRE_DEFAUT.includes(b as BlocDoc)), ...ORDRE_DEFAUT.filter((b) => !x.ordre!.includes(b))].filter((b, i, a) => a.indexOf(b) === i) } : {}),
    ...(x.entete && typeof x.entete === "object" ? { entete: {
      libre: !!x.entete.libre, hauteur: num(x.entete.hauteur, 20, 200, 72),
      pos: Object.fromEntries(BLOCS_ENTETE.map((b) => { const q = x.entete!.pos?.[b.key]; return [b.key, { x: Math.max(0, Math.min(300, Number(q?.x) || 0)), y: Math.max(0, Math.min(200, Number(q?.y) || 0)), w: Math.max(15, Math.min(300, Number(q?.w) || 60)) }]; })),
    } } : {}),
  };
}

/** Émetteur (l'entreprise) d'après les réglages ; logo commun avec le ticket. */
export function emetteurDe(t: { name: string; settings: { shop?: { legalName?: string; address?: string; zip?: string; city?: string; phone?: string; siret?: string; vatNumber?: string }; company?: Record<string, unknown>; posLogo?: { version: number } } }): { emetteur: DocData["emetteur"]; logoUrl: string | null } {
  const shop = t.settings.shop ?? {};
  const co = (t.settings.company?.coordonnees ?? {}) as { address2?: string; address3?: string };
  return {
    emetteur: {
      nom: shop.legalName || t.name,
      adresse: [shop.address, co.address2, co.address3, [shop.zip, shop.city].filter(Boolean).join(" ")].filter((x): x is string => !!x),
      telephone: shop.phone, siret: shop.siret, tva: shop.vatNumber,
    },
    logoUrl: t.settings.posLogo ? `/app/fichier/logo?v=${t.settings.posLogo.version}` : null,
  };
}
