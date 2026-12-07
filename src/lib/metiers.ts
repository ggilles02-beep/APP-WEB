// Profils métiers : c'est ici que le logiciel s'adapte à chaque activité.
// Ajouter un métier = ajouter une entrée dans METIERS, sans toucher au reste du code.

export type ModuleKey = "stock" | "clients" | "tables" | "prestataire";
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
  paymentMethods: string[];
  ticketHeader: string;
  ticketFooter: string;
  loyalty?: { enabled: boolean; pointsPerEuro: number; threshold: number; rewardCents: number };
  shop?: { legalName?: string; address?: string; zip?: string; city?: string; phone?: string; siret?: string; vatNumber?: string };
  registers?: string[];
  markdownReasons?: string[];
  cashDenominations?: number[];
  ticketOptions?: { showVatDetail: boolean; showSeller: boolean; showHash: boolean; showCustomer: boolean };
  posLayout?: PosLayout;
};

// ---- Écran de vente paramétrable (réservé au gérant) ----
export type PosFunctionKey = "reglements" | "cloture" | "dernier" | "offrir" | "journal" | "tableau" | "annuler" | "attente";
export type PosFunction = { key: PosFunctionKey; label: string; color: string; visible: boolean };
export type PosBlockKey = "keypad" | "client" | "quickPay" | "note" | "park" | "discounts";
export type PosLayout = {
  functions: PosFunction[];
  tileSize: "s" | "m" | "l";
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
};
export const POS_BLOCKS: Record<PosBlockKey, string> = {
  keypad: "Pavé numérique",
  client: "Choix du client / prestataire",
  quickPay: "Boutons de paiement rapide",
  note: "Bouton Note (addition provisoire)",
  park: "Mise en attente de ticket",
  discounts: "Remises (ligne et ticket)",
};
export const DEFAULT_FUNC_COLOR = "#0c3558";
export function defaultPosLayout(metier: string): PosLayout {
  const order: PosFunctionKey[] = ["reglements", "cloture", "dernier", "offrir", "journal", "tableau", "annuler", "attente"];
  return {
    functions: order.map((key) => ({
      key,
      label: POS_FUNCTIONS[key],
      color: DEFAULT_FUNC_COLOR,
      visible: metier === "restauration" ? true : key !== "offrir" || metier === "detail",
    })),
    tileSize: metier === "restauration" ? "l" : "m",
    columns: 0,
    showThumb: true,
    blocks: { keypad: true, client: true, quickPay: true, note: metier !== "detail", park: true, discounts: true },
  };
}
/** Disposition enregistrée par le gérant, complétée par la disposition par défaut du métier. */
export function posLayoutFor(metier: string, settings: TenantSettings): PosLayout {
  const d = defaultPosLayout(metier);
  const saved = settings.posLayout;
  if (!saved) return d;
  const known = new Set(saved.functions.map((f) => f.key));
  return {
    ...d,
    ...saved,
    blocks: { ...d.blocks, ...saved.blocks },
    functions: [...saved.functions.filter((f) => f.key in POS_FUNCTIONS), ...d.functions.filter((f) => !known.has(f.key)).map((f) => ({ ...f, visible: false }))],
  };
}

export const DEFAULT_LOYALTY = { enabled: false, pointsPerEuro: 1, threshold: 100, rewardCents: 500 };
export const DEFAULT_MARKDOWN = ["Casse", "Périmé", "Vol / démarque inconnue", "Usage interne", "Erreur de réception"];
export const DEFAULT_DENOMINATIONS = [50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100, 50, 20, 10, 5, 2, 1];
export const DEFAULT_TICKET_OPTIONS = { showVatDetail: true, showSeller: true, showHash: true, showCustomer: true };

export const MODULES: Record<ModuleKey, { label: string; description: string }> = {
  stock: { label: "Gestion du stock", description: "Suivi des quantités, décompte à chaque vente." },
  clients: { label: "Fichier clients", description: "Associer un client à une vente, historique d'achats." },
  tables: { label: "Tables et service", description: "Numéro de table, sur place ou à emporter." },
  prestataire: { label: "Prestataire", description: "Indiquer quel employé a réalisé la prestation." },
};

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
      modules: { stock: true, clients: true, tables: false, prestataire: false },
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
      modules: { stock: false, clients: false, tables: true, prestataire: false },
      productTypes: ["produit", "formule"],
      productFields: [
        { key: "allergenes", label: "Allergènes", type: "text" },
        { key: "composition", label: "Composition du menu", type: "text" },
        { key: "poste", label: "Poste de préparation", type: "select", options: ["Cuisine", "Bar"] },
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
      modules: { stock: false, clients: true, tables: false, prestataire: true },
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
