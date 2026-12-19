import {
  type AnyPgColumn,
  customType,
  pgTable,
  uuid,
  text,
  integer,
  bigint,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uniqueIndex,
  primaryKey,
  index,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import type { TenantSettings } from "@/lib/metiers";

// Un "tenant" = un commerçant client du logiciel. Toutes les données lui sont rattachées.
export const tenants = pgTable("tenants", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  metier: text("metier").notNull(), // detail | restauration | services
  settings: jsonb("settings").$type<TenantSettings>().notNull(),
  // Compteurs de numérotation (tickets, clôtures)
  lastSaleNumber: integer("last_sale_number").notNull().default(0),
  lastClosureNumber: integer("last_closure_number").notNull().default(0),
  lastSaleHash: text("last_sale_hash").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name").notNull(),
    passwordHash: text("password_hash").notNull(),
    role: text("role").notNull().default("vendeur"), // gerant | vendeur
    active: boolean("active").notNull().default(true),
    // Double authentification (TOTP, lib/totp.ts) : facultative, par utilisateur.
    totpSecret: text("totp_secret"),
    totpActif: boolean("totp_actif").notNull().default(false),
    // Code serveur (Mobilité) : empreinte bcrypt, jamais le code.
    pinHash: text("pin_hash"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("users_email_idx").on(t.email)],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("#64748b"),
    position: integer("position").notNull().default(0),
    active: boolean("active").notNull().default(true),
  },
  (t) => [index("categories_tenant_idx").on(t.tenantId)],
);

export const products = pgTable(
  "products",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "set null" }),
    // Déclinaison (taille, couleur…) : renvoie à l'article « référence ». values = une valeur par dimension utilisée.
    parentId: uuid("parent_id").references((): AnyPgColumn => products.id, { onDelete: "cascade" }),
    variant: jsonb("variant").$type<{ key: string; values: string[] }>(),
    name: text("name").notNull(),
    sku: text("sku"),
    type: text("type").notNull().default("produit"), // produit | poids | formule | prestation
    priceCents: integer("price_cents").notNull(), // prix TTC en centimes (au kg pour "poids")
    vatRate: integer("vat_rate").notNull(), // en centièmes de % : 2000 = 20 %
    stock: doublePrecision("stock"), // null = pas de suivi de stock
    costCents: integer("cost_cents"), // prix d'achat HT, pour la valorisation du stock
    attributes: jsonb("attributes").$type<Record<string, unknown>>().notNull().default({}),
    // Fiche article détaillée (nature, classement, cases, tarification…) : voir lib/articles.ts
    profile: jsonb("profile").$type<Record<string, string | boolean | number | null>>().notNull().default({}),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    updatedBy: text("updated_by"),
  },
  (t) => [index("products_tenant_idx").on(t.tenantId), index("products_parent_idx").on(t.parentId)],
);

// Tiers (GYL 10 déc.) : une seule table pour les clients (et prospects) et les fournisseurs, distingués par « type ».
export const customers = pgTable(
  "tiers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    notes: text("notes"),
    attributes: jsonb("attributes").$type<Record<string, unknown>>().notNull().default({}),
    type: text("type").notNull().default("client"), // client | fournisseur
    status: text("status").notNull().default("client"), // client | prospect (clients)
    loyaltyCard: text("loyalty_card"),
    loyaltyPoints: integer("loyalty_points").notNull().default(0),
    // RGPD : consentement explicite aux communications commerciales
    marketingConsent: boolean("marketing_consent").notNull().default(false),
    marketingConsentAt: timestamp("marketing_consent_at", { withTimezone: true }),
    anonymizedAt: timestamp("anonymized_at", { withTimezone: true }),
    // Fiche complète (Général / Informations)
    code: text("code"), // code client automatique (préfixe + compteur)
    kind: text("kind").notNull().default("particulier"), // particulier | entreprise
    closed: boolean("closed").notNull().default(false), // client fermé (plus proposé en caisse)
    profile: jsonb("profile").$type<Record<string, string>>().notNull().default({}),
    createdBy: text("created_by"),
    updatedBy: text("updated_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("tiers_tenant_idx").on(t.tenantId, t.type)],
);

export const closures = pgTable(
  "closures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    userId: uuid("user_id").references(() => users.id),
    salesCount: integer("sales_count").notNull(),
    totalCents: integer("total_cents").notNull(),
    totals: jsonb("totals")
      .$type<{ byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }>; counted?: number | null }>()
      .notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("closures_tenant_number_idx").on(t.tenantId, t.number)],
);

// Une vente validée n'est jamais modifiée ni supprimée (exigence anti-fraude).
export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    userId: uuid("user_id").references(() => users.id),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    closureId: uuid("closure_id").references(() => closures.id),
    // Ticket d'annulation : référence le ticket annulé (l'original n'est jamais modifié)
    cancelsSaleId: uuid("cancels_sale_id"),
    totalCents: integer("total_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    vatCents: integer("vat_cents").notNull(),
    extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
    hash: text("hash").notNull(),
    // Journée de caisse pendant laquelle la vente a été faite
    dayId: uuid("day_id"),
    // Numérotation et chaîne propres à chaque caisse (vide / null = série historique d'avant).
    caisse: text("caisse").notNull().default(""),
    caisseNumber: integer("caisse_number"),
    prevHash: text("prev_hash"),
    // Formule de l'empreinte (lib/empreinte.ts) : 1 = d'origine, 2 = avec client, arrondi et règlements (18 déc. 2026).
    hashVersion: integer("hash_version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sales_tenant_number_idx").on(t.tenantId, t.number),
    uniqueIndex("sales_tenant_caisse_number_idx").on(t.tenantId, t.caisse, t.caisseNumber),
    index("sales_tenant_closure_idx").on(t.tenantId, t.closureId),
  ],
);

// Clôtures périodiques NF525 (mensuelles et annuelles) : totaux de la période, grand total perpétuel, chaînées entre elles par type.
export const cloturesPeriodiques = pgTable(
  "clotures_periodiques",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // mois | annee
    periode: text("periode").notNull(), // AAAA-MM ou AAAA
    nbTickets: integer("nb_tickets").notNull(),
    ventesCents: bigint("ventes_cents", { mode: "number" }).notNull(),
    annulationsCents: bigint("annulations_cents", { mode: "number" }).notNull(),
    totalCents: bigint("total_cents", { mode: "number" }).notNull(),
    grandTotalCents: bigint("grand_total_cents", { mode: "number" }).notNull(),
    totals: jsonb("totals").$type<{ byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }> }>().notNull(),
    prevHash: text("prev_hash").notNull().default(""),
    hash: text("hash").notNull(),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("clotures_periodiques_periode_idx").on(t.tenantId, t.type, t.periode)],
);

// Familles comptables des articles (comptes de ventes, d'achats et de TVA) ; l'article y est rattaché par son code (profile.familleComptable).
export const famillesComptables = pgTable(
  "familles_comptables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    compteVente: text("compte_vente").notNull().default(""),
    compteAchat: text("compte_achat").notNull().default(""),
    compteTvaVente: text("compte_tva_vente").notNull().default(""),
    compteTvaAchat: text("compte_tva_achat").notNull().default(""),
    compteStock: text("compte_stock").notNull().default(""),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("familles_comptables_code_idx").on(t.tenantId, t.code)],
);

// Fiches techniques (métiers de la bouche) : recette d'un article fabriqué et ses lignes d'ingrédients.
export const fichesTechniques = pgTable(
  "fiches_techniques",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    rendement: doublePrecision("rendement").notNull().default(1),
    uniteRendement: text("unite_rendement").notNull().default("portion"),
    pertePct: doublePrecision("perte_pct").notNull().default(0),
    minutes: integer("minutes").notNull().default(0),
    tauxHoraireCents: integer("taux_horaire_cents").notNull().default(0),
    fraisCents: integer("frais_cents").notNull().default(0),
    margeCiblePct: doublePrecision("marge_cible_pct"),
    coutEnregistreCents: integer("cout_enregistre_cents").notNull().default(0),
    enregistreLe: timestamp("enregistre_le", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("fiches_techniques_produit_idx").on(t.productId)],
);
export const ficheLignes = pgTable(
  "fiche_lignes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    ficheId: uuid("fiche_id").notNull().references(() => fichesTechniques.id, { onDelete: "cascade" }),
    ingredientId: uuid("ingredient_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    qte: doublePrecision("qte").notNull().default(0),
    unite: text("unite").notNull().default(""),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("fiche_lignes_fiche_idx").on(t.ficheId)],
);

// Ordres de fabrication : production d'un article depuis sa fiche technique.
export const ordresFabrication = pgTable(
  "ordres_fabrication",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    quantite: doublePrecision("quantite").notNull().default(1),
    statut: text("statut").notNull().default("lance"), // lance | termine | annule
    datePrevue: text("date_prevue").notNull(),
    quantiteProduite: doublePrecision("quantite_produite"),
    pertes: doublePrecision("pertes").notNull().default(0),
    note: text("note").notNull().default(""),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    termineLe: timestamp("termine_le", { withTimezone: true }),
  },
  (t) => [uniqueIndex("ordres_fabrication_number_idx").on(t.tenantId, t.number)],
);

// Traiteur : événements (devis, production, courses).
export const evenementsTraiteur = pgTable(
  "evenements_traiteur",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: text("number").notNull(),
    nom: text("nom").notNull(),
    clientId: uuid("client_id").references((): AnyPgColumn => customers.id, { onDelete: "set null" }),
    dateEvenement: text("date_evenement").notNull(),
    convives: integer("convives").notNull().default(0),
    statut: text("statut").notNull().default("devis"), // devis | confirme | realise | annule
    note: text("note").notNull().default(""),
    devisDocId: uuid("devis_doc_id").references((): AnyPgColumn => salesDocs.id, { onDelete: "set null" }),
    commandeDocId: uuid("commande_doc_id").references((): AnyPgColumn => salesDocs.id, { onDelete: "set null" }),
    createdBy: text("created_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("evenements_traiteur_number_idx").on(t.tenantId, t.number)],
);
export const evenementLignes = pgTable(
  "evenement_lignes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    evenementId: uuid("evenement_id").notNull().references(() => evenementsTraiteur.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    qte: doublePrecision("qte").notNull().default(1),
    prixCents: integer("prix_cents").notNull().default(0),
    position: integer("position").notNull().default(0),
  },
  (t) => [index("evenement_lignes_evt_idx").on(t.evenementId)],
);

// Compteur et dernière empreinte de chaque caisse (une chaîne par caisse).
export const caisseCompteurs = pgTable(
  "caisse_compteurs",
  {
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    caisse: text("caisse").notNull(),
    lastNumber: integer("last_number").notNull().default(0),
    lastHash: text("last_hash").notNull().default(""),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.caisse] })],
);

export const saleLines = pgTable("sale_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  saleId: uuid("sale_id")
    .notNull()
    .references(() => sales.id, { onDelete: "cascade" }),
  productId: uuid("product_id").references(() => products.id, { onDelete: "set null" }),
  label: text("label").notNull(),
  quantity: doublePrecision("quantity").notNull(),
  unitPriceCents: integer("unit_price_cents").notNull(),
  vatRate: integer("vat_rate").notNull(),
  discountCents: integer("discount_cents").notNull().default(0),
  totalCents: integer("total_cents").notNull(),
  note: text("note"), // ex. « sans oignons »
  /** Choix des groupes d'options (restauration) : bon cuisine seulement, jamais sur le ticket client. */
  options: text("options"),
  seller: text("seller"), // vendeur de la ligne (réglage de caisse « Saisie ligne de ticket »)
  /** Garantie figée à la vente (GYL 16 déc.) : durée de la fiche article (ou défaut de la société), dates de début et de fin AAAA-MM-JJ. */
  garantieMois: integer("garantie_mois"),
  garantieDebut: text("garantie_debut"),
  garantieFin: text("garantie_fin"),
  /** Promotions appliquées (comprises dans discountCents) : [{id, n, nom, cents}]. */
  promos: jsonb("promos").$type<{ id: string; n: number; nom: string; cents: number }[]>(),
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  saleId: uuid("sale_id")
    .notNull()
    .references(() => sales.id, { onDelete: "cascade" }),
  method: text("method").notNull(),
  amountCents: integer("amount_cents").notNull(),
});

// Historique de tous les mouvements de stock (ventes, annulations, entrées, sorties, inventaires).
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    type: text("type").notNull(), // vente | annulation | entree | sortie | inventaire | ajustement
    quantity: doublePrecision("quantity").notNull(), // positif = entrée, négatif = sortie
    stockAfter: doublePrecision("stock_after"),
    saleId: uuid("sale_id").references(() => sales.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => users.id),
    note: text("note"),
    piece: text("piece"), // n° de pièce d'un mouvement exceptionnel (plusieurs lignes)
    motif: text("motif"),
    etablissement: text("etablissement"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("stock_mov_tenant_idx").on(t.tenantId, t.createdAt), index("stock_mov_product_idx").on(t.productId)],
);

// Journal des évènements : qui a fait quoi et quand (connexions, paramètres, imports, exports…).
export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    userName: text("user_name").notNull().default(""),
    type: text("type").notNull(), // connexion | parametres | equipe | import | export | cloture | annulation
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Chaîne NF525 du journal (lib/journal.ts) : vide pour les évènements d'avant le 18 déc. 2026.
    seq: integer("seq"),
    prevHash: text("prev_hash"),
    hash: text("hash"),
  },
  (t) => [index("events_tenant_idx").on(t.tenantId, t.createdAt)],
);

// Compteur et dernière empreinte du journal des évènements (une chaîne par commerce).
export const journalChaine = pgTable("journal_chaine", {
  tenantId: uuid("tenant_id").primaryKey().references(() => tenants.id, { onDelete: "cascade" }),
  lastNumber: integer("last_number").notNull().default(0),
  lastHash: text("last_hash").notNull().default(""),
});

// Journées de caisse : ouverture (fonds de départ) puis fermeture (comptage, écart, Z).
/** Postes connectés (caisses et bornes de prix) : dernier signal reçu (Administration › Caisses connectées). */
export const caissesConnexions = pgTable(
  "caisses_connexions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    poste: text("poste").notNull(),
    type: text("type").notNull().default("caisse"), // caisse | borne
    caisseCode: text("caisse_code").notNull(),
    userName: text("user_name"),
    appareil: text("appareil"),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    lastSeen: timestamp("last_seen", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("caisses_connexions_poste_idx").on(t.tenantId, t.poste)],
);

/** Opérations de caisse enregistrées (fiche Paramètres › Opérations de caisse) ; comptent dans la journée par mode de règlement. */
export const operationsCaisse = pgTable(
  "operations_caisse",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    dayId: uuid("day_id"),
    caisseCode: text("caisse_code").notNull(),
    operation: text("operation").notNull(),
    label: text("label").notNull(),
    sens: text("sens").notNull(), // entree | sortie
    mode: text("mode").notNull(), // mode de paiement lié
    reglement: text("reglement").notNull(), // mode réellement encaissé ou décaissé
    amountCents: integer("amount_cents").notNull(),
    commentaire: text("commentaire"),
    userName: text("user_name"),
    reservationId: uuid("reservation_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("operations_caisse_day_idx").on(t.tenantId, t.dayId)],
);

export const days = pgTable(
  "days",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    caisseCode: text("caisse_code").notNull(),
    caisseLabel: text("caisse_label").notNull(),
    workDate: text("work_date").notNull(), // AAAA-MM-JJ
    status: text("status").notNull().default("open"), // open | closed
    openingFundCents: integer("opening_fund_cents").notNull().default(0),
    sellerName: text("seller_name").notNull().default(""),
    openedBy: text("opened_by").notNull(),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedBy: text("closed_by"),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    salesCount: integer("sales_count"),
    totalCents: integer("total_cents"),
    expectedCashCents: integer("expected_cash_cents"),
    countedCashCents: integer("counted_cash_cents"),
    note: text("note"),
    closureId: uuid("closure_id").references(() => closures.id),
  },
  (t) => [
    index("days_tenant_idx").on(t.tenantId, t.openedAt),
    uniqueIndex("days_one_open_idx").on(t.tenantId, t.caisseCode).where(sql`status = 'open'`),
  ],
);

const bytea = customType<{ data: Buffer }>({ dataType: () => "bytea" });
// Fichiers du commerce (logo…), servis par /app/fichier/[kind].
export const assets = pgTable(
  "assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // logo
    mime: text("mime").notNull(),
    data: bytea("data").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("assets_tenant_kind_idx").on(t.tenantId, t.kind)],
);

// ---- Achats et inventaires (module Gestion) ----
/** Pied de pièce (GYL, 9 déc.) : remise globale %, port HT et son taux de TVA, acompte versé (centimes). */
/** En-tête de pièce (GYL, 9 déc.) : commercial, référence interne, devise. */
export type InfosPiece = { etablissement?: string; commercial?: string; refInterne?: string; devise?: string; souhaitLe?: string; demandeur?: string; refus?: string; refusPar?: string; caisse?: string; origine?: "caisse" | "negoce"; revision?: number; versionDe?: string; remplacePar?: string; ticketId?: string };
/** Frais du pied (GYL 9 déc. : « port et frais autres taxe et éco-participation ») : montant ou % du HT après remise ; tva < 0 = non soumis à TVA. */
export type PiedFrais = { montantCents?: number; pct?: number; tva: number };
export type Pied = { remisePct?: number; portCents?: number; portTva?: number; portPct?: number; acompteCents?: number; frais?: Partial<Record<"frais" | "taxes" | "eco", PiedFrais>> };
export type OrderLine = { productId: string; name: string; qty: number; received: number; unitCostCents: number | null; ecoCents?: number };
export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    supplier: text("supplier").notNull(),
    status: text("status").notNull().default("brouillon"), // brouillon | envoyee | partielle | recue | annulee
    expectedDate: text("expected_date"),
    note: text("note"),
    lines: jsonb("lines").$type<OrderLine[]>().notNull().default([]),
    pied: jsonb("pied").$type<Pied>().notNull().default({}),
    createdBy: text("created_by").notNull().default(""),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("po_tenant_number_idx").on(t.tenantId, t.number)],
);

export type RevientReception = { date: string; par: string; frais: { label: string; cents: number; methode: string }[]; lignes: { productId: string; qty: number; paNetCents: number; fraisCents: number; ecoCents: number; revientUnitCents: number }[]; remisePct?: number };
export type ReceptionLine = { productId: string; name: string; qty: number; unitCostCents: number | null; facture?: number; ecoCents?: number; /** Date de péremption du lot (AAAA-MM-JJ), GYL 10 déc. */ dlc?: string };
export const receptions = pgTable(
  "receptions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    orderId: uuid("order_id").references(() => purchaseOrders.id, { onDelete: "set null" }),
    annonceId: uuid("annonce_id"),
    supplier: text("supplier").notNull(),
    deliveryNote: text("delivery_note"),
    lines: jsonb("lines").$type<ReceptionLine[]>().notNull().default([]),
    createdBy: text("created_by").notNull().default(""),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    pied: jsonb("pied").$type<Pied>().notNull().default({}),
    // Dernier calcul du prix de revient (Achat › Traitements) : frais répartis et revient par ligne.
    revient: jsonb("revient").$type<RevientReception | null>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("rec_tenant_number_idx").on(t.tenantId, t.number)],
);

// ---- Préférences enregistrées en base (tickets en attente, recherches enregistrées, modèles…) ----
export const preferences = pgTable(
  "preferences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().default(""), // "" = commune à l'entreprise
    cle: text("cle").notNull(),
    valeur: jsonb("valeur").$type<unknown>().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("preferences_tenant_user_cle_idx").on(t.tenantId, t.userId, t.cle)],
);

// ---- Vente négoce (devis, commandes clients, livraisons, factures) ----
export type NegoceLine = { productId: string; name: string; sku: string | null; qty: number; priceCents: number; vatRate: number; remisePct: number; done?: number; garantieMois?: number | null; garantieDebut?: string | null; garantieFin?: string | null };
// GYL 10 déc. : table mère des pièces de vente, renommée « pieces_vente » (colonne nature).
export const salesDocs = pgTable(
  "pieces_vente",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    type: text("nature").notNull(), // devis | proforma | commande | preparation | livraison | facture | acompte | retour | avoir_stock | avoir
    number: integer("number").notNull(),
    status: text("status").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    customerName: text("customer_name").notNull(),
    customerRef: text("customer_ref"),
    date: text("date").notNull(), // AAAA-MM-JJ
    dueDate: text("due_date"),
    lines: jsonb("lines").$type<NegoceLine[]>().notNull().default([]),
    totalHtCents: integer("total_ht_cents").notNull().default(0),
    totalTvaCents: integer("total_tva_cents").notNull().default(0),
    totalTtcCents: integer("total_ttc_cents").notNull().default(0),
    sourceIds: jsonb("source_ids").$type<string[]>().notNull().default([]),
    pied: jsonb("pied").$type<Pied>().notNull().default({}),
    note: text("note"),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    paymentMethod: text("payment_method"),
    createdBy: text("created_by").notNull().default(""),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("pieces_vente_tenant_nature_number_idx").on(t.tenantId, t.type, t.number)],
);

/** expected = stock bloqué à la création de la liste ; mvt = mouvements depuis (ventes…), figés à la validation ; importe = quantité venue d'un fichier. */
export type InventoryLine = { productId: string; name: string; sku: string | null; category: string | null; expected: number; counted: number | null; mvt?: number; importe?: boolean };
export const inventories = pgTable(
  "inventories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    label: text("label").notNull(),
    status: text("status").notNull().default("en_cours"), // en_cours | valide | abandonne
    type: text("type").notNull().default("tournant"), // total | tournant (GYL 10 déc.)
    dateInventaire: text("date_inventaire"), // AAAA-MM-JJ, choisie à la création (GYL 11 déc.)
    etablissement: text("etablissement"), // code de l'établissement inventorié (GYL 12 déc.) ; vide = stock total (anciens inventaires)
    depot: text("depot"), // code du dépôt inventorié (GYL 12 déc.) ; vide = stock total
    lines: jsonb("lines").$type<InventoryLine[]>().notNull().default([]),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    validatedBy: text("validated_by"),
    validatedAt: timestamp("validated_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("inv_tenant_number_idx").on(t.tenantId, t.number)],
);

// ---- Gestion des tables (restauration) : ticket en cours d'une table, partagé entre les caisses ----
export type TableLine = { productId: string; quantity: number; discountCents: number; note?: string; opts?: string; supp?: number; env?: number; /** Temps de formule déjà envoyés en cuisine (Mobilité). */ tenv?: number[]; /** Temps de service de la ligne (article à la carte). */ tl?: number; /** Temps choisi par le serveur par groupe de formule. */ tg?: Record<string, number>; /** Table d'origine quand deux tables ont été fusionnées (pour les séparer à nouveau). */ orig?: string };
export const tableTickets = pgTable(
  "table_tickets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableCode: text("table_code").notNull(),
    covers: integer("covers"),
    lines: jsonb("lines").$type<TableLine[]>().notNull().default([]),
    discountCents: integer("discount_cents").notNull().default(0),
    customerId: uuid("customer_id"),
    extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
    totalCents: integer("total_cents").notNull().default(0),
    openedBy: text("opened_by").notNull().default(""),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("table_tickets_tenant_table_idx").on(t.tenantId, t.tableCode)],
);

// ---- Mobilité (commande tablette) : bons envoyés à la cuisine ou au bar ----
export type BonLigne = { label: string; quantity: number; opts?: string; note?: string; temps?: string };
export const mobiliteBons = pgTable("mobilite_bons", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  tableCode: text("table_code").notNull(),
  poste: text("poste").notNull(),
  lines: jsonb("lines").$type<BonLigne[]>().notNull().default([]),
  sentBy: text("sent_by").notNull().default(""),
  sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  status: text("status").notNull().default("nouveau"),
  readyAt: timestamp("ready_at", { withTimezone: true }),
});

// ---- Réservations de tables (restauration) : table, date, heure d'arrivée ----
export const reservationsTables = pgTable(
  "reservations_tables",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    tableCode: text("table_code").notNull(),
    day: text("day").notNull(), // AAAA-MM-JJ
    heure: text("heure").notNull(), // HH:MM
    covers: integer("covers").notNull().default(2),
    nom: text("nom").notNull().default(""),
    telephone: text("telephone").notNull().default(""),
    customerId: uuid("customer_id"),
    note: text("note").notNull().default(""),
    status: text("status").notNull().default("prevue"), // prevue | arrivee | annulee
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reservations_tables_tenant_day_idx").on(t.tenantId, t.day)],
);

/** Réservations d'articles par un client, avec arrhes éventuelles (GYL 16 déc.) : le stock réservé n'est plus disponible, rien n'est vendu avant le retrait. */
export type ResaLigne = { productId: string; name: string; sku: string | null; quantity: number; discountCents: number };
export const reservationsClients = pgTable(
  "reservations_clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    customerName: text("customer_name").notNull(),
    lines: jsonb("lines").$type<ResaLigne[]>().notNull().default([]),
    totalCents: integer("total_cents").notNull().default(0),
    arrhesCents: integer("arrhes_cents").notNull().default(0),
    arrhesReglement: text("arrhes_reglement"),
    arrhesSort: text("arrhes_sort"), // null (en cours) | imputees | gardees | remboursees
    retraitLe: text("retrait_le").notNull(), // AAAA-MM-JJ
    status: text("status").notNull().default("active"), // active | retiree | annulee | expiree
    caisseCode: text("caisse_code"),
    saleId: uuid("sale_id"),
    note: text("note"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("reservations_clients_num_idx").on(t.tenantId, t.number), index("reservations_clients_statut_idx").on(t.tenantId, t.status)],
);

// ---- Planning (services) : rendez-vous par prestataire ----
export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    day: text("day").notNull(), // AAAA-MM-JJ
    start: text("start").notNull(), // HH:MM
    durationMin: integer("duration_min").notNull().default(30),
    prestataire: text("prestataire").notNull().default(""),
    customerId: uuid("customer_id"),
    customerName: text("customer_name").notNull().default(""),
    productId: uuid("product_id"),
    prestation: text("prestation").notNull().default(""),
    status: text("status").notNull().default("prevu"), // prevu | arrive | termine | absent | annule
    note: text("note").notNull().default(""),
    saleId: uuid("sale_id"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("appointments_tenant_day_idx").on(t.tenantId, t.day)],
);

// ---- Stock par dépôt et transferts entre dépôts ----
/** Quantité d'un article dans un dépôt autre que le dépôt principal (le principal = stock total − autres dépôts − en transit). */
export const stockDepots = pgTable(
  "stock_depots",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    depot: text("depot").notNull(),
    qty: doublePrecision("qty").notNull().default(0),
  },
  (t) => [uniqueIndex("stock_depots_unq").on(t.tenantId, t.productId, t.depot)],
);

export type TransfertLine = { productId: string; name: string; sku: string | null; dimension: string; qty: number; recu?: number; prixCents?: number; vatRate?: number; series?: string[]; qtyDemandee?: number };
export const transferts = pgTable(
  "transferts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    depotFrom: text("depot_from").notNull(),
    depotTo: text("depot_to").notNull(),
    status: text("status").notNull(), // demande | emis (en transit) | recu | ecart | annule
    lines: jsonb("lines").$type<TransfertLine[]>().notNull(),
    note: text("note"),
    createdBy: text("created_by"),
    emisLe: timestamp("emis_le", { withTimezone: true }),
    emisPar: text("emis_par"),
    recuLe: timestamp("recu_le", { withTimezone: true }),
    recuPar: text("recu_par"),
    factureNumber: integer("facture_number"),
    factureLe: timestamp("facture_le", { withTimezone: true }),
    facturePar: text("facture_par"),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("transferts_tenant_number_idx").on(t.tenantId, t.number)],
);

// ---- Annonces de livraison (avis d'expédition fournisseur) : aucun effet sur le stock avant la réception ----
export type AnnonceLine = { productId: string; name: string; qty: number; unitCostCents: number | null; recu: number; ecoCents?: number };
export const annonces = pgTable(
  "annonces",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    orderId: uuid("order_id").references(() => purchaseOrders.id, { onDelete: "set null" }),
    supplier: text("supplier").notNull(),
    reference: text("reference"), // n° d'expédition ou de bon du fournisseur
    expectedDate: text("expected_date"),
    status: text("status").notNull().default("annoncee"), // annoncee | partielle | recue | annulee
    lines: jsonb("lines").$type<AnnonceLine[]>().notNull().default([]),
    note: text("note"),
    createdBy: text("created_by").notNull().default(""),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    pied: jsonb("pied").$type<Pied>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("annonces_tenant_number_idx").on(t.tenantId, t.number)],
);

// ---- Numéros de série (articles « suivis par numéro de série ») ----
export type SerieEvenement = { date: string; type: "reception" | "import" | "transfert" | "reception_transfert" | "vente" | "annulation" | "sortie" | "correction"; ref: string; detail?: string; par?: string };
export const numerosSerie = pgTable(
  "numeros_serie",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "cascade" }),
    numero: text("numero").notNull(),
    statut: text("statut").notNull().default("stock"), // stock | transit | vendu | sorti
    depot: text("depot"),
    saleId: uuid("sale_id"),
    customerId: uuid("customer_id"),
    historique: jsonb("historique").$type<SerieEvenement[]>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("numeros_serie_unq").on(t.tenantId, t.productId, t.numero), index("numeros_serie_num_idx").on(t.tenantId, t.numero)],
);

// ---- Factures fournisseurs (générées depuis les réceptions) ----
export type FactureFournLine = { productId: string; name: string; qty: number; unitCostCents: number; vatRate: number; receptionId: string; ecoCents?: number };
export const facturesFournisseurs = pgTable(
  "factures_fournisseurs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    type: text("type").notNull().default("facture"), // facture | avoir_stock (retour au fournisseur, sortie de stock) | avoir (financier)
    supplier: text("supplier").notNull(),
    supplierRef: text("supplier_ref"), // n° de la facture chez le fournisseur
    date: text("date").notNull(),
    dueDate: text("due_date"),
    status: text("status").notNull().default("a_payer"), // a_payer | payee | annulee
    paidAt: timestamp("paid_at", { withTimezone: true }),
    lines: jsonb("lines").$type<FactureFournLine[]>().notNull().default([]),
    totalHtCents: integer("total_ht_cents").notNull().default(0),
    totalTvaCents: integer("total_tva_cents").notNull().default(0),
    totalTtcCents: integer("total_ttc_cents").notNull().default(0),
    sourceIds: jsonb("source_ids").$type<string[]>().notNull().default([]),
    note: text("note"),
    createdBy: text("created_by").notNull().default(""),
    infos: jsonb("infos").$type<InfosPiece>().notNull().default({}),
    pied: jsonb("pied").$type<Pied>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("factfourn_tenant_type_number_idx").on(t.tenantId, t.type, t.number)],
);

// ---------- Prévisionnel (objectifs, charges, suivi du réel) ----------
// Objectifs : une ligne par année, scénario, établissement, axe (global, famille, vendeur), clé et indicateur ; 12 valeurs mensuelles.
export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    annee: integer("annee").notNull(),
    scenario: text("scenario").notNull().default("realiste"), // prudent | realiste | optimiste
    etablissement: text("etablissement").notNull().default(""),
    axe: text("axe").notNull().default("global"), // global | famille | vendeur
    cle: text("cle").notNull().default(""),
    indicateur: text("indicateur").notNull(),
    mois: jsonb("mois").$type<number[]>().notNull().default([]),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("budgets_unq").on(t.tenantId, t.annee, t.scenario, t.etablissement, t.axe, t.cle, t.indicateur)],
);

// Charges prévues : fixes (montant par période) ou variables (% du CA).
export const charges = pgTable("charges", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  libelle: text("libelle").notNull(),
  categorie: text("categorie").notNull(),
  nature: text("nature").notNull().default("fixe"), // fixe | variable
  montantCents: integer("montant_cents").notNull().default(0), // montant HT par échéance (fixe)
  pct: doublePrecision("pct").notNull().default(0), // % du CA HT (variable)
  periodicite: text("periodicite").notNull().default("mensuel"), // mensuel | trimestriel | semestriel | annuel | ponctuel
  moisDebut: text("mois_debut"), // AAAA-MM
  moisFin: text("mois_fin"),
  tvaRate: integer("tva_rate").notNull().default(0),
  etablissement: text("etablissement").notNull().default(""),
  actif: boolean("actif").notNull().default(true),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Suivi du réel : montant HT constaté par charge et par mois.
export const chargesReelles = pgTable(
  "charges_reelles",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    chargeId: uuid("charge_id").notNull().references(() => charges.id, { onDelete: "cascade" }),
    mois: text("mois").notNull(), // AAAA-MM
    montantCents: integer("montant_cents").notNull(),
    note: text("note"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("charges_reelles_unq").on(t.tenantId, t.chargeId, t.mois)],
);


// ---- Promotions de la vente détail (GYL 10 déc., niveau C) : règle détaillée dans lib/promotions.ts (RegleP) ----
export const promotions = pgTable(
  "promotions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    nom: text("nom").notNull(),
    actif: boolean("actif").notNull().default(true),
    debut: text("debut"),
    fin: text("fin"),
    regle: jsonb("regle").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    createdBy: text("created_by"),
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    updatedBy: text("updated_by"),
    historique: jsonb("historique").$type<{ date: string; par: string; changes: string[]; ajoutes?: string[]; retires?: string[] }[]>().notNull().default([]),
  },
  (t) => [uniqueIndex("promotions_tenant_number_idx").on(t.tenantId, t.number)],
);

// ---- CRM (GYL 12 déc.) : interactions, opportunités, tâches ----
export const crmInteractions = pgTable(
  "crm_interactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("note"), // appel | mail | visite | note
    subject: text("subject").notNull().default(""),
    body: text("body").notNull().default(""),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_interactions_cust_idx").on(t.tenantId, t.customerId, t.createdAt)],
);
export const crmOpportunites = pgTable(
  "crm_opportunites",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    etape: text("etape").notNull().default("Nouveau"),
    montantCents: integer("montant_cents").notNull().default(0),
    probabilite: integer("probabilite").notNull().default(10),
    closeDate: text("close_date"),
    owner: text("owner").notNull().default(""),
    note: text("note").notNull().default(""),
    /** Établissement de rattachement (facultatif, vide = visible partout). */
    etablissement: text("etablissement").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_opportunites_tenant_idx").on(t.tenantId, t.etape)],
);
export const crmTaches = pgTable(
  "crm_taches",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "cascade" }),
    opportuniteId: uuid("opportunite_id").references(() => crmOpportunites.id, { onDelete: "set null" }),
    title: text("title").notNull(),
    dueDate: text("due_date").notNull(),
    assigned: text("assigned").notNull().default(""),
    done: boolean("done").notNull().default(false),
    doneAt: timestamp("done_at", { withTimezone: true }),
    autoKey: text("auto_key"),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("crm_taches_tenant_idx").on(t.tenantId, t.done, t.dueDate)],
);

// ---- Abonnements (facturation récurrente) et relances de factures (GYL 12 déc.) ----
export const abonnements = pgTable(
  "abonnements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    customerName: text("customer_name").notNull(),
    label: text("label").notNull().default(""),
    lines: jsonb("lines").$type<NegoceLine[]>().notNull().default([]),
    periodicite: text("periodicite").notNull().default("mensuelle"), // mensuelle | trimestrielle | annuelle
    jour: integer("jour").notNull().default(1),
    dateDebut: text("date_debut").notNull(),
    dateFin: text("date_fin"),
    statut: text("statut").notNull().default("actif"), // actif | suspendu | resilie | termine
    prochaine: text("prochaine").notNull(),
    dernier: text("dernier"),
    nbFactures: integer("nb_factures").notNull().default(0),
    delaiJours: integer("delai_jours").notNull().default(30),
    note: text("note").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("abonnements_tenant_idx").on(t.tenantId, t.statut, t.prochaine)],
);
export const abonnementEcheances = pgTable(
  "abonnement_echeances",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    abonnementId: uuid("abonnement_id").notNull().references(() => abonnements.id, { onDelete: "cascade" }),
    periode: text("periode").notNull(),
    docId: uuid("doc_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("abonnement_echeances_uniq").on(t.abonnementId, t.periode)],
);
export const relancesFactures = pgTable(
  "relances_factures",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    docId: uuid("doc_id").notNull(),
    niveau: integer("niveau").notNull(),
    date: text("date").notNull(),
    userName: text("user_name").notNull().default(""),
    objet: text("objet").notNull().default(""),
    corps: text("corps").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("relances_factures_doc_idx").on(t.tenantId, t.docId, t.niveau)],
);

// ---- Tâches planifiées (GYL 12 déc.) ----
export const tachesPlanifiees = pgTable(
  "taches_planifiees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    nom: text("nom").notNull(),
    type: text("type").notNull(), // abonnements | relances | rappel
    params: jsonb("params").$type<Record<string, string>>().notNull().default({}),
    frequence: text("frequence").notNull().default("quotidienne"), // heures | quotidienne | hebdomadaire | mensuelle
    heure: text("heure").notNull().default("07:00"),
    jour: integer("jour").notNull().default(1),
    pas: integer("pas").notNull().default(1),
    actif: boolean("actif").notNull().default(true),
    prochaine: text("prochaine").notNull(), // AAAA-MM-JJ HH:MM, heure de Paris
    derniere: text("derniere"),
    dernierStatut: text("dernier_statut"),
    dernierMessage: text("dernier_message").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("taches_planifiees_due_idx").on(t.actif, t.prochaine)],
);
export const tachesPlanifieesJournal = pgTable(
  "taches_planifiees_journal",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    tacheId: uuid("tache_id"),
    nom: text("nom").notNull(),
    debut: text("debut").notNull(),
    statut: text("statut").notNull(),
    message: text("message").notNull().default(""),
    declencheur: text("declencheur").notNull().default("auto"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("taches_planifiees_journal_idx").on(t.tenantId, t.createdAt)],
);

// ---- Logistique : expéditions (GYL 12 déc.) ----
export const expeditions = pgTable(
  "expeditions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    docId: uuid("doc_id"),
    customerId: uuid("customer_id").references(() => customers.id, { onDelete: "set null" }),
    customerName: text("customer_name").notNull(),
    transporteur: text("transporteur").notNull().default(""),
    suivi: text("suivi").notNull().default(""),
    colis: integer("colis").notNull().default(1),
    poidsKg: text("poids_kg").notNull().default(""),
    datePrevue: text("date_prevue"),
    dateExpedition: text("date_expedition"),
    dateLivraison: text("date_livraison"),
    statut: text("statut").notNull().default("a_preparer"), // a_preparer | expediee | livree
    note: text("note").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("expeditions_tenant_number_idx").on(t.tenantId, t.number), index("expeditions_tenant_statut_idx").on(t.tenantId, t.statut)],
);

export type RetourLigne = { saleLineId: string; productId: string | null; label: string; qty: number; unitCents: number };
export const bons = pgTable(
  "bons",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    kind: text("kind").notNull().default("avoir"),
    initialCents: integer("initial_cents").notNull(),
    balanceCents: integer("balance_cents").notNull(),
    expires: text("expires"),
    origine: text("origine").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("bons_tenant_code_idx").on(t.tenantId, t.code)],
);
export const retoursClients = pgTable(
  "retours_clients",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    saleId: uuid("sale_id").references(() => sales.id, { onDelete: "set null" }),
    saleNumber: integer("sale_number"),
    mode: text("mode").notNull().default("controle"),
    lines: jsonb("lines").$type<RetourLigne[]>().notNull().default([]),
    totalCents: integer("total_cents").notNull().default(0),
    bonCode: text("bon_code"),
    remboursement: text("remboursement").notNull().default("bon"), // bon | especes
    motif: text("motif").notNull().default(""),
    userName: text("user_name").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("retours_clients_tenant_number_idx").on(t.tenantId, t.number)],
);

/** Historique daté des prix d'achat et de revient d'un article (GYL 12 déc.) : valorisation d'un stock à une date passée. */
export const prixHistorique = pgTable(
  "prix_historique",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
    productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
    dateEffet: timestamp("date_effet", { withTimezone: true }).notNull().defaultNow(),
    paFiche: integer("pa_fiche"),
    prFiche: integer("pr_fiche"),
    dernierPa: integer("dernier_pa"),
    dernierPr: integer("dernier_pr"),
    pmpPa: integer("pmp_pa"),
    source: text("source").notNull().default(""),
    ref: text("ref").notNull().default(""),
    reconstitue: boolean("reconstitue").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("prix_historique_produit_date_idx").on(t.tenantId, t.productId, t.dateEffet)],
);

// ---- Commerciaux / vendeurs : fichier distinct des utilisateurs, rattachement facultatif ----
export const vendeurs = pgTable("vendeurs", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  code: text("code").notNull().default(""),
  active: boolean("active").notNull().default(true),
  userId: uuid("user_id").references((): AnyPgColumn => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// ---- Pourboires : hors ticket, hors TVA, hors chaîne NF525 ----
export const pourboires = pgTable("pourboires", {
  id: uuid("id").primaryKey().defaultRandom(),
  tenantId: uuid("tenant_id").notNull().references(() => tenants.id, { onDelete: "cascade" }),
  saleId: uuid("sale_id").references(() => sales.id, { onDelete: "set null" }),
  dayId: uuid("day_id"),
  workDate: text("work_date").notNull(),
  caisseCode: text("caisse_code").notNull().default(""),
  userId: uuid("user_id"),
  userName: text("user_name").notNull().default(""),
  method: text("method").notNull(), // carte | especes
  amountCents: integer("amount_cents").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
