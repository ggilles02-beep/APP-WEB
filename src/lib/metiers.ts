import type { PeripheriqueAutre } from "./peripheriques-autres";
// Profils métiers : c'est ici que le logiciel s'adapte à chaque activité.
// Ajouter un métier = ajouter une entrée dans METIERS, sans toucher au reste du code.

export type ModuleKey = "stock" | "clients" | "tables" | "prestataire" | "salle" | "planning" | "data" | "series" | "recettes" | "mobilite";
export type ProductType = "produit" | "poids" | "formule" | "prestation";

export type CustomField = {
  key: string;
  label: string;
  type: "text" | "number" | "select" | "boolean";
  options?: string[];
};

export type TenantSettings = {
  modules: Record<ModuleKey, boolean>;
  productTypes: ProductType[];
  productFields: CustomField[];
  customerFields: CustomField[];
  vatRates: number[]; // en centièmes de % : 2000 = 20 %
  vatDefault?: number; // TVA du dossier : taux de tous les articles sans taux propre
  paymentMethods: string[];
  ticketHeader: string;
  ticketFooter: string;
  loyalty?: { enabled: boolean; pointsPerEuro: number; threshold: number; rewardCents: number };
  shop?: { legalName?: string; address?: string; zip?: string; city?: string; phone?: string; siret?: string; vatNumber?: string };
  registers?: string[];
  markdownReasons?: string[];
  entryReasons?: string[];
  cashDenominations?: number[];
  ticketOptions?: { showVatDetail: boolean; showSeller: boolean; showHash: boolean; showCustomer: boolean; showLogo?: boolean };
  posLayout?: PosLayout;
  /** Activité précise choisie à la création (prêt-à-porter, bar, coiffure…). */
  activite?: string;
  /** Plan de salle (module Gestion des tables). */
  salles?: { code: string; nom: string; tables: { code: string; places: number }[] }[];
  /** Planning : heures d'ouverture et pas des créneaux. */
  planning?: { debut: string; fin: string; pas: number };
  /** Durée d'occupation d'une table réservée, en minutes (défaut 90). */
  reservationDuree?: number;
  caisses?: Caisse[];
  dailyMessage?: { text: string; active: boolean };
  postes?: Poste[];
  /** Logo de l'entreprise en filigrane sur l'écran de vente (fichier dans la table assets). */
  posLogo?: PosLogo;
  /** Paramètres société (Administration), rangés par rubrique : voir lib/societe.ts. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  company?: Record<string, any>;
  /** Modèles d'analyse créés par le commerce (module STATISTICS). */
  analyses?: import("./analyses-modeles").Modele[];
};

export type PosLogo = {
  version: number; // change à chaque nouveau fichier (cache du navigateur)
  opacity: number; // en %, 5 à 60
  size: "s" | "m" | "l";
  position: "center" | "top" | "bottom";
  where: "ticket" | "articles" | "both";
};

// ---- Écran de vente paramétrable (réservé au gérant) ----
export type PosFunctionKey = "reglements" | "cloture" | "dernier" | "offrir" | "journal" | "tableau" | "annuler" | "attente" | "tiroir" | "operations" | "flash";
export type PosFunction = { key: PosFunctionKey; label: string; color: string; visible: boolean };
export type PosBlockKey = "keypad" | "client" | "quickPay" | "note" | "park" | "discounts";
/** Bouton du bas de l'écran de caisse (GYL 10 déc.) : une fonction, un article ou un emplacement vide ; désactivé = masqué. */
export type PosBouton = { type: "fonction" | "article" | "vide"; key?: PosFunctionKey; productId?: string; label: string; color: string; actif: boolean; /** Largeur en colonnes de la grille (1 par défaut). */ largeur?: number };
export type PosTouches = { ordre: (string | null)[]; masques?: string[] };
export type PosLayout = {
  functions: PosFunction[];
  /** Boutons du bas, dans l'ordre de la grille (lignes de gauche à droite). */
  boutons?: PosBouton[];
  /** Nombre de colonnes de la grille des boutons du bas. */
  colonnesBoutons?: number;
  /** Touches d'articles par catégorie (clé « tout » ou id de catégorie) : ordre choisi (null = touche vide) et articles retirés. */
  touches?: Record<string, PosTouches>;
  /** Boutons de paiement rapide du ticket (codes des modes, dans l'ordre ; vide = 3 premiers modes acceptés). */
  paiementsRapides?: string[];
  /** Largeur de la partie ticket en pixels (vide = largeur par défaut). */
  largeurTicket?: number;
  /** Nombre de lignes de touches d'articles affichées (vide = automatique) ; les boutons du bas prennent la hauteur restante. */
  lignesTouches?: number;
  /** Nombre de lignes visibles du ticket (vide = automatique) ; le pavé et les boutons dessous prennent la hauteur restante. */
  lignesTicket?: number;
  tileSize: "xs" | "s" | "m" | "l";
  columns: number; // 0 = automatique
  showThumb: boolean;
  blocks: Record<PosBlockKey, boolean>;
};
export const POS_FUNCTIONS: Record<PosFunctionKey, string> = {
  reglements: "Règlements",
  cloture: "Clôture",
  dernier: "Dernier ticket",
  offrir: "Offrir la ligne",
  journal: "Journal des ventes",
  tableau: "Tableau de bord",
  annuler: "Annuler un ticket",
  attente: "Tickets en attente",
  tiroir: "Ouvrir le tiroir",
  operations: "Opérations de caisse",
  flash: "Flash stock",
};
export const POS_BLOCKS: Record<PosBlockKey, string> = {
  keypad: "Pavé numérique",
  client: "Choix du client / prestataire",
  quickPay: "Boutons de paiement rapide",
  note: "Bouton Note (addition provisoire)",
  park: "Mise en attente de ticket",
  discounts: "Remises (ligne et ticket)",
};
export const DEFAULT_FUNC_COLOR = "#0e3a5f";
/** Ancien ordre des fonctions (4 colonnes) ; nouvel ordre GYL 10 déc. : « Offrir » sous « Tableau de bord », « Tickets en attente » sous « Annuler un ticket » (3 colonnes). */
const ANCIEN_ORDRE: PosFunctionKey[] = ["reglements", "cloture", "dernier", "offrir", "journal", "tableau", "annuler", "attente", "tiroir"];
export const ORDRE_BOUTONS: PosFunctionKey[] = ["reglements", "cloture", "dernier", "journal", "tableau", "annuler", "tiroir", "offrir", "attente"];
export const COLONNES_BOUTONS = 3;
const boutonDe = (f: PosFunction): PosBouton => ({ type: "fonction", key: f.key, label: f.label, color: f.color, actif: f.visible });
export function defaultPosLayout(metier: string): PosLayout {
  const functions = [...ORDRE_BOUTONS, "operations" as const, "flash" as const].map((key) => ({
    key,
    label: POS_FUNCTIONS[key],
    color: DEFAULT_FUNC_COLOR,
    visible: key === "operations" || key === "flash" ? false : metier === "restauration" ? true : key !== "offrir" || metier === "detail",
  }));
  return {
    functions,
    boutons: functions.map(boutonDe),
    colonnesBoutons: COLONNES_BOUTONS,
    tileSize: "s", // GYL (8 déc.) : boutons articles plus petits par défaut
    columns: 0,
    showThumb: true,
    blocks: { keypad: true, client: true, quickPay: true, note: metier !== "detail", park: true, discounts: true },
  };
}
/** Disposition enregistrée par le gérant, complétée par la disposition par défaut du métier. */
export function posLayoutFor(metier: string, settings: TenantSettings, caisse?: Caisse): PosLayout {
  const d = defaultPosLayout(metier);
  const saved = caisse?.prefs.ownLayout && caisse.layout ? caisse.layout : settings.posLayout;
  if (!saved) return d;
  const known = new Set(saved.functions.map((f) => f.key));
  const functions = [...saved.functions.filter((f) => f.key in POS_FUNCTIONS), ...d.functions.filter((f) => !known.has(f.key)).map((f) => ({ ...f, visible: f.key === "tiroir" }))];
  // Disposition enregistrée avant les boutons paramétrables : ancien ordre par défaut → nouvel ordre sur 3 colonnes.
  const ancien = functions.filter((f) => ANCIEN_ORDRE.includes(f.key)).map((f) => f.key).join() === ANCIEN_ORDRE.join();
  const boutons = saved.boutons?.length
    ? saved.boutons.filter((b) => b.type !== "fonction" || (b.key && b.key in POS_FUNCTIONS))
    : (ancien ? ORDRE_BOUTONS.map((k) => functions.find((f) => f.key === k)!) : functions).map(boutonDe);
  return {
    ...d,
    ...saved,
    blocks: { ...d.blocks, ...saved.blocks },
    functions,
    boutons,
    colonnesBoutons: saved.colonnesBoutons || COLONNES_BOUTONS,
  };
}

export const DEFAULT_LOYALTY = { enabled: false, pointsPerEuro: 1, threshold: 100, rewardCents: 500 };
export const DEFAULT_MARKDOWN = ["Casse", "Démarque", "Périmé", "Vol / démarque inconnue", "Don", "Usage interne", "Erreur de réception"];
/** Motifs proposés pour une entrée exceptionnelle (Paramètres › Motifs de démarque). */
export const DEFAULT_ENTREES = ["Entrée exceptionnelle", "Retour", "Correction de stock", "Trouvé à l'inventaire", "Don reçu"];
export const DEFAULT_DENOMINATIONS = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
export const DEFAULT_TICKET_OPTIONS = { showVatDetail: true, showSeller: true, showHash: true, showCustomer: true, showLogo: false };

export const MODULES: Record<ModuleKey, { label: string; description: string }> = {
  stock: { label: "Gestion du stock", description: "Suivi des quantités, décompte à chaque vente." },
  clients: { label: "Fichier clients", description: "Associer un client à une vente, historique d'achats." },
  tables: { label: "Tables et service", description: "Numéro de table, sur place ou à emporter." },
  prestataire: { label: "Prestataire", description: "Indiquer quel employé a réalisé la prestation." },
  salle: { label: "Gestion des tables", description: "Plan de salle sur l'écran de caisse : tables libres ou occupées, ticket par table, transfert, fusion, addition (restaurants, bars)." },
  planning: { label: "Planning", description: "Agenda des rendez-vous par prestataire sur l'écran de caisse ; un rendez-vous s'encaisse en un clic (services)." },
  data: { label: "Data", description: "Module des données : import, export, sauvegarde et statistiques (réservé au gérant)." },
  recettes: { label: "Fiches techniques", description: "Recette des articles fabriqués : ingrédients, coût de revient, prix conseillé, allergènes (métiers de la bouche)." },
  mobilite: { label: "Mobilité", description: "Prise de commande sur tablette en salle : plan de salle, articles et options, envoi cuisine et bar, addition vers la caisse (métiers de la bouche)." },
  series: { label: "Numéros de série", description: "Suivi par numéro de série des articles qui le demandent (case de la fiche article) : saisie à la réception, au transfert et à la vente, traçabilité." },
};

/** Activités précises : chacune préconfigure les modules à la création (tout reste modifiable dans Paramètres). */
export type Activite = { key: string; label: string; modules?: Partial<Record<ModuleKey, boolean>>; dimensions?: boolean };
export const ACTIVITES: Record<string, Activite[]> = {
  detail: [
    { key: "pret_a_porter", label: "Prêt-à-porter", dimensions: true },
    { key: "chaussures", label: "Chaussures", dimensions: true },
    { key: "boutique", label: "Boutique / cadeaux", dimensions: false },
    { key: "epicerie", label: "Épicerie", dimensions: false },
    { key: "cave", label: "Cave", dimensions: false },
    { key: "autre_detail", label: "Autre commerce", dimensions: false },
  ],
  restauration: [
    { key: "restaurant", label: "Restaurant", modules: { salle: true, tables: true } },
    { key: "bar", label: "Bar", modules: { salle: true, tables: true } },
    { key: "cafe", label: "Café / brasserie", modules: { salle: true, tables: true } },
    { key: "snack", label: "Snack / restauration rapide", modules: { salle: false, tables: true } },
    { key: "boulangerie", label: "Boulangerie / pâtisserie", modules: { salle: false, tables: false } },
  ],
  services: [
    { key: "coiffure", label: "Coiffure", modules: { planning: true, prestataire: true } },
    { key: "institut", label: "Institut de beauté", modules: { planning: true, prestataire: true } },
    { key: "garage", label: "Garage", modules: { planning: true, prestataire: true, stock: true, series: true } },
    { key: "reparation", label: "Réparation", modules: { planning: true, prestataire: true, stock: true, series: true } },
    { key: "autre_service", label: "Autre service", modules: { planning: true } },
  ],
};
export function activiteOf(metier: string, key?: string) {
  return ACTIVITES[metier]?.find((a) => a.key === key);
}

/** Modules ajoutés après la création du commerce : valeur par défaut selon le métier tant que le gérant n'a rien choisi. */
export function withModuleDefaults(s: TenantSettings, metier: string): TenantSettings {
  const def = METIERS[metier]?.settings.modules;
  if (!def) return s;
  const m = { ...s.modules };
  for (const k of Object.keys(def) as ModuleKey[]) if (m[k] === undefined) m[k] = def[k];
  return { ...s, modules: m };
}

export const PRODUCT_TYPES: Record<ProductType, string> = {
  produit: "Produit",
  poids: "Produit au poids (prix au kg)",
  formule: "Menu / formule",
  prestation: "Prestation de service",
};

export const PAYMENT_LABELS: Record<string, string> = {
  especes: "Espèces",
  cb: "Carte bancaire",
  cheque: "Chèque",
  ticket_resto: "Titre-restaurant",
  avoir: "Avoir",
  arrhes: "Arrhes déjà versées",
};

type MetierProfile = {
  label: string;
  description: string;
  icon: string;
  settings: TenantSettings;
  demo: { category: string; color: string; products: { name: string; price: number; vat: number; type?: ProductType; attributes?: Record<string, unknown> }[] }[];
};

export const METIERS: Record<string, MetierProfile> = {
  detail: {
    label: "Commerce de détail",
    description: "Boutique, prêt-à-porter, épicerie, cave…",
    icon: "🛍️",
    settings: {
      modules: { stock: true, clients: true, tables: false, prestataire: false, salle: false, planning: false, data: true, series: false, recettes: false, mobilite: false },
      productTypes: ["produit", "poids"],
      productFields: [
        { key: "marque", label: "Marque", type: "text" },
        { key: "taille", label: "Taille", type: "text" },
        { key: "couleur", label: "Couleur", type: "text" },
        { key: "code_barre", label: "Code-barres", type: "text" },
      ],
      customerFields: [{ key: "taille_habituelle", label: "Taille habituelle", type: "text" }],
      vatRates: [2000, 1000, 550, 210],
      paymentMethods: ["especes", "cb", "cheque", "avoir"],
      ticketHeader: "",
      ticketFooter: "Merci de votre visite !",
    },
    demo: [
      {
        category: "Vêtements",
        color: "#6366f1",
        products: [
          { name: "T-shirt coton", price: 1990, vat: 2000, attributes: { taille: "M", couleur: "Blanc" } },
          { name: "Jean slim", price: 4990, vat: 2000, attributes: { taille: "40", couleur: "Bleu" } },
          { name: "Pull laine", price: 5900, vat: 2000 },
        ],
      },
      {
        category: "Accessoires",
        color: "#f59e0b",
        products: [
          { name: "Casquette", price: 1500, vat: 2000 },
          { name: "Ceinture cuir", price: 2900, vat: 2000 },
        ],
      },
      {
        category: "Épicerie fine",
        color: "#10b981",
        products: [
          { name: "Café en grains", price: 2400, vat: 550, type: "poids" },
          { name: "Confiture artisanale", price: 650, vat: 550 },
        ],
      },
    ],
  },
  restauration: {
    label: "Restauration",
    description: "Restaurant, bar, café, snack, boulangerie…",
    icon: "🍽️",
    settings: {
      modules: { stock: true, clients: false, tables: true, prestataire: false, salle: true, planning: false, data: true, series: false, recettes: true, mobilite: true },
      productTypes: ["produit", "formule"],
      productFields: [
        { key: "allergenes", label: "Allergènes", type: "text" },
        { key: "composition", label: "Composition du menu", type: "text" },
        { key: "poste", label: "Poste de préparation", type: "select", options: ["Cuisine", "Bar"] },
        { key: "temps", label: "Temps de service", type: "select", options: ["Avec la commande", "Entrée", "Plat", "Dessert", "Temps 4"] },
      ],
      customerFields: [],
      vatRates: [1000, 2000, 550],
      paymentMethods: ["especes", "cb", "ticket_resto"],
      ticketHeader: "",
      ticketFooter: "Merci et à bientôt !",
    },
    demo: [
      {
        category: "Plats",
        color: "#ef4444",
        products: [
          { name: "Burger maison", price: 1450, vat: 1000, attributes: { poste: "Cuisine", allergenes: "Gluten, lait" } },
          { name: "Salade César", price: 1250, vat: 1000, attributes: { poste: "Cuisine" } },
          { name: "Menu du jour", price: 1690, vat: 1000, type: "formule", attributes: { composition: "Entrée + plat + dessert" } },
        ],
      },
      {
        category: "Boissons",
        color: "#3b82f6",
        products: [
          { name: "Café", price: 180, vat: 1000, attributes: { poste: "Bar" } },
          { name: "Soda 33 cl", price: 350, vat: 1000, attributes: { poste: "Bar" } },
          { name: "Verre de vin", price: 550, vat: 2000, attributes: { poste: "Bar" } },
        ],
      },
      {
        category: "Desserts",
        color: "#ec4899",
        products: [
          { name: "Tiramisu", price: 650, vat: 1000 },
          { name: "Crème brûlée", price: 600, vat: 1000 },
        ],
      },
    ],
  },
  services: {
    label: "Services",
    description: "Coiffure, institut, garage, réparation…",
    icon: "✂️",
    settings: {
      modules: { stock: true, clients: true, tables: false, prestataire: true, salle: false, planning: true, data: true, series: false, recettes: false, mobilite: false },
      productTypes: ["prestation", "produit"],
      productFields: [{ key: "duree", label: "Durée (minutes)", type: "number" }],
      customerFields: [
        { key: "date_naissance", label: "Date de naissance", type: "text" },
        { key: "preferences", label: "Préférences / remarques techniques", type: "text" },
      ],
      vatRates: [2000, 1000, 550],
      paymentMethods: ["especes", "cb", "cheque"],
      ticketHeader: "",
      ticketFooter: "Merci de votre confiance !",
    },
    demo: [
      {
        category: "Prestations",
        color: "#8b5cf6",
        products: [
          { name: "Coupe femme", price: 3500, vat: 2000, type: "prestation", attributes: { duree: 45 } },
          { name: "Coupe homme", price: 2200, vat: 2000, type: "prestation", attributes: { duree: 30 } },
          { name: "Coloration", price: 5500, vat: 2000, type: "prestation", attributes: { duree: 90 } },
        ],
      },
      {
        category: "Produits",
        color: "#14b8a6",
        products: [
          { name: "Shampoing 250 ml", price: 1800, vat: 2000 },
          { name: "Soin réparateur", price: 2400, vat: 2000 },
        ],
      },
    ],
  },
};

export function formatVat(rate: number) {
  return `${(rate / 100).toLocaleString("fr-FR")} %`;
}


// ---- Paramétrage des caisses (plusieurs postes par commerce) ----
export type CaisseSale = {
  defaultCustomerId: string; // "" = client de passage
  customerEntry: boolean; // choix du client sur l'écran de vente
  customerByName: boolean; // recherche du client par son nom
  attachLastTicket: boolean; // bouton pour rattacher le dernier ticket à un client
  customerThresholdCents: number; // au-delà, client obligatoire (0 = jamais)
  gridPreposition: boolean; // revenir sur « Tout » après chaque vente
  autoNewLine: boolean; // un nouvel article crée toujours une nouvelle ligne
  showBasePrice: boolean; // afficher le prix unitaire sous chaque ligne
  priceMode: "ttc" | "ht";
  zeroPriceControl: "aucun" | "avertir" | "bloquer";
  invoiceOverThreshold: boolean;
  invoiceIfCompany: boolean;
  emptyLinesAllowed: boolean;
  pauseBeforeNext: boolean; // garder l'écran « vente enregistrée » jusqu'à un appui
  validateChequePrint: boolean;
  forceUppercase: boolean;
};
export type CaissePrefs = {
  autoPrint: boolean; // ouvrir le ticket à imprimer après chaque vente
  confirmEmpty: boolean; // demander confirmation avant de vider le ticket
  defaultService: string; // restauration : Sur place / À emporter / Livraison
  ownLayout: boolean; // disposition de l'écran de vente propre à cette caisse
  printEnabled: boolean; // impression du ticket activée sur cette caisse
  apercu: "auto" | "demande"; // aperçu avant chaque impression, ou seulement sur demande
  copies: number; // nombre d'exemplaires du ticket
  printAddition: boolean; // restauration : impression de la note (addition)
  printKitchen: boolean; // restauration : ticket cuisine (à venir)
  drawer: "especes" | "toujours" | "jamais"; // ouverture du tiroir-caisse à l'encaissement
  ownTicket: boolean; // modèle de ticket propre à cette caisse
  ticket?: TicketModel;
  /** Gestion des vendeurs / caissiers (GYL 15 déc.). */
  vendeur: {
    entete: boolean; // vendeur choisi en en-tête du ticket
    reprise: "aucune" | "dernier"; // reprise du vendeur du ticket précédent
    ligne: boolean; // vendeur choisi ligne par ligne
    repriseLigne1: "caisse" | "entete"; // vendeur de la 1re ligne : du poste ou de l'en-tête
    repriseSuivant: "entete" | "precedente"; // lignes suivantes : de l'en-tête ou de la ligne précédente
    obligatoire: boolean; // un vendeur est exigé pour valider
    parDefaut: string; // identifiant de l'utilisateur proposé d'office (vide = le vendeur connecté)
  };
  /** Modes de paiement (GYL 15 déc.). Les modes autorisés sont dans options.complements.paiements. */
  paiement: {
    rendu: string; // mode de règlement qui peut dépasser le total et dans lequel la monnaie est rendue
    ecartChange: string; // mode utilisé pour l'écart de change (enregistré seulement)
    retour: "avoir"; // mode de remboursement d'un retour de ticket
    liaison: boolean; // liaison des règlements aux pièces (enregistré seulement)
  };
  /** Autres réglages de la fiche caisse décrits dans lib/reglages-caisse.ts (clé → valeur). */
  reglages?: Record<string, boolean | string | number>;
};
/** Modèle de ticket (général dans Paramètres > Modèle de ticket, ou propre à une caisse). */
export type TicketModel = { header: string; footer: string; showVatDetail: boolean; showSeller: boolean; showHash: boolean; showCustomer: boolean; showLogo: boolean; mise?: string };
/** Périphériques branchés sur l'appareil de cette caisse (poste de travail). */
export type Peripheriques = {
  imprimante: { connexion: "systeme" | "usb" | "serie" | "reseau" | "service"; nom: string; adresse: string; largeur: 58 | 80; charset: "pc858" | "pc850" | "wpc1252"; coupe: boolean; vitesse: number; modele?: string };
  tiroir: { branchement: "imprimante" | "independant" | "aucun"; broche: 0 | 1; impulsion: number };
  lecteur: { mode: "clavier" | "camera" | "serie"; suffixe: "entree" | "tab" | "aucun" };
  afficheur: { type: "aucun" | "ecran" | "serie"; message: string; modele?: string };
  tpe: { type: "aucun" | "autonome" | "connecte"; connexion: "" | "usb" | "serie" | "reseau"; adresse: string };
  balance: { type: "aucun" | "serie" | "usb"; protocole: string; modele?: string };
  /** Borne de prix (vérificateur de prix) rattachée à la caisse (GYL 10 déc.). */
  borne: { type: "aucune" | "ecran" | "reseau"; nom: string; adresse: string; message: string; delai: number };
  /** Périphériques supplémentaires : autres imprimantes ticket, imprimantes A4, bornes… (GYL 11 déc.). */
  autres?: PeripheriqueAutre[];
};
export const DEFAULT_PERIPHERIQUES: Peripheriques = {
  imprimante: { connexion: "systeme", nom: "", adresse: "", largeur: 80, charset: "pc858", coupe: true, vitesse: 9600 },
  tiroir: { branchement: "imprimante", broche: 0, impulsion: 100 },
  lecteur: { mode: "clavier", suffixe: "entree" },
  afficheur: { type: "aucun", message: "Bienvenue" },
  tpe: { type: "autonome", connexion: "", adresse: "" },
  balance: { type: "aucun", protocole: "" },
  borne: { type: "aucune", nom: "", adresse: "", message: "Scannez un article", delai: 8 },
};
export function peripheriquesFor(c: { peripheriques?: Partial<Peripheriques> }): Peripheriques {
  const p = c.peripheriques ?? {};
  return {
    ...(Object.fromEntries(
      (Object.keys(DEFAULT_PERIPHERIQUES) as (keyof Peripheriques)[]).filter((k) => k !== "autres").map((k) => [k, { ...DEFAULT_PERIPHERIQUES[k], ...((p[k] as object) ?? {}) }]),
    ) as unknown as Peripheriques),
    autres: Array.isArray(p.autres) ? p.autres : [],
  };
}
/** Modèle de ticket à utiliser pour une caisse (le sien, ou le modèle général). */
export function ticketModelFor(s: TenantSettings, c?: { prefs?: Partial<CaissePrefs> }): TicketModel {
  const o = { ...DEFAULT_TICKET_OPTIONS, ...s.ticketOptions };
  const general: TicketModel = { header: s.ticketHeader, footer: s.ticketFooter, ...o };
  if (c?.prefs?.ownTicket && c.prefs.ticket) return { ...general, ...c.prefs.ticket };
  // La mise en page choisie sur la fiche de la caisse vaut même sans modèle de ticket propre.
  return c?.prefs?.ticket?.mise ? { ...general, mise: c.prefs.ticket.mise } : general;
}
/** Onglets Compléments, Gestion, Remise, Journées et Fin de journée de la fiche caisse (GYL 10 déc.). */
export type CaisseOptions = {
  complements: { paiements: string[]; afficherStock: boolean };
  gestion: { stockNegatif: "autoriser" | "avertir" | "bloquer"; verrouillageMin: number; parametrageCaisse: boolean };
  remise: { ligneMaxPct: number; ticketMaxPct: number; offrir: boolean };
  journees: { ouverture: "manuelle" | "automatique"; heureFermeture: string };
  fin: { comptageObligatoire: boolean; ecartTolereCents: number; zAuto: boolean };
  /** Retour client (GYL 11 déc.) : avec contrôle = ticket d'origine scanné ; sans contrôle = retour libre (droit « retourSansControle »). */
  retours: { mode: "controle" | "libre"; delaiJours: number };
};
export const DEFAULT_CAISSE_OPTIONS: CaisseOptions = {
  complements: { paiements: [], afficherStock: true },
  gestion: { stockNegatif: "autoriser", verrouillageMin: 0, parametrageCaisse: true },
  remise: { ligneMaxPct: 100, ticketMaxPct: 100, offrir: true },
  journees: { ouverture: "manuelle", heureFermeture: "" },
  fin: { comptageObligatoire: false, ecartTolereCents: 0, zAuto: true },
  retours: { mode: "controle", delaiJours: 0 },
};
export function optionsCaisse(c?: { options?: Partial<{ [K in keyof CaisseOptions]: Partial<CaisseOptions[K]> }> } | null): CaisseOptions {
  const o = c?.options ?? {};
  return Object.fromEntries(
    (Object.keys(DEFAULT_CAISSE_OPTIONS) as (keyof CaisseOptions)[]).map((k) => [k, { ...DEFAULT_CAISSE_OPTIONS[k], ...(o[k] ?? {}) }]),
  ) as CaisseOptions;
}
export type CaisseFund = {
  amountCents: number; // fonds de caisse habituel
  countAtOpening: boolean;
  keepAtClosure: boolean; // le fonds reste dans le tiroir à la clôture
};
export type Caisse = {
  code: string;
  rank: number;
  label: string;
  unavailable: boolean;
  /** Dépôt par défaut (code ; anciennes fiches : nom). Les ventes sortent de ce dépôt. */
  depot: string;
  /** Établissement de la caisse (code) et dépôts utilisables parmi les siens (GYL 10 déc.). */
  etablissement?: string;
  depots?: string[];
  sale: CaisseSale;
  prefs: CaissePrefs;
  fund: CaisseFund;
  layout?: PosLayout;
  peripheriques?: Partial<Peripheriques>;
  options?: Partial<{ [K in keyof CaisseOptions]: Partial<CaisseOptions[K]> }>;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
};
export const DEFAULT_CAISSE_SALE: CaisseSale = {
  defaultCustomerId: "", customerEntry: true, customerByName: true, attachLastTicket: false, customerThresholdCents: 0,
  gridPreposition: true, autoNewLine: false, showBasePrice: true, priceMode: "ttc", zeroPriceControl: "avertir",
  invoiceOverThreshold: false, invoiceIfCompany: false, emptyLinesAllowed: false, pauseBeforeNext: true,
  validateChequePrint: false, forceUppercase: false,
};
export const DEFAULT_CAISSE_PREFS: CaissePrefs = { autoPrint: false, confirmEmpty: true, defaultService: "Sur place", ownLayout: false,
  printEnabled: true, apercu: "demande", copies: 1, printAddition: true, printKitchen: false, drawer: "especes", ownTicket: false,
  vendeur: { entete: false, reprise: "aucune", ligne: false, repriseLigne1: "caisse", repriseSuivant: "entete", obligatoire: false, parDefaut: "" },
  paiement: { rendu: "especes", ecartChange: "", retour: "avoir", liaison: false },
};
export const DEFAULT_CAISSE_FUND: CaisseFund = { amountCents: 15000, countAtOpening: false, keepAtClosure: true };

export function newCaisse(code: string, rank: number, label: string, by: string): Caisse {
  const now = new Date().toISOString();
  return {
    code, rank, label, unavailable: false, depot: "Principal",
    sale: { ...DEFAULT_CAISSE_SALE }, prefs: { ...DEFAULT_CAISSE_PREFS }, fund: { ...DEFAULT_CAISSE_FUND },
    createdAt: now, createdBy: by, updatedAt: now, updatedBy: by,
  };
}
/** Caisses du commerce, triées par rang (reprend les anciens noms de « registers » s'il n'y a pas encore de fiches). */
export function caissesFor(settings: TenantSettings): Caisse[] {
  const list = settings.caisses?.length
    ? settings.caisses
    : (settings.registers?.length ? settings.registers : ["Caisse 1"]).map((name, i) =>
        newCaisse(String(i + 1).padStart(3, "0"), i + 1, name, "—"),
      );
  return list
    .map((c) => ({ ...c, sale: { ...DEFAULT_CAISSE_SALE, ...c.sale }, prefs: { ...DEFAULT_CAISSE_PREFS, ...c.prefs }, fund: { ...DEFAULT_CAISSE_FUND, ...c.fund } }))
    .sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code));
}

// ---- Postes de travail : chaque appareil déclaré reçoit une caisse fixée par le gérant ----
export type Poste = { id: string; name: string; caisseCode: string; createdAt: string; createdBy: string; updatedAt: string; updatedBy: string };
export const POSTE_COOKIE = "caisse_poste_id";
