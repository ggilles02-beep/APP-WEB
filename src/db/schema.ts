import {
  pgTable,
  uuid,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  doublePrecision,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";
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
    name: text("name").notNull(),
    sku: text("sku"),
    type: text("type").notNull().default("produit"), // produit | poids | formule | prestation
    priceCents: integer("price_cents").notNull(), // prix TTC en centimes (au kg pour "poids")
    vatRate: integer("vat_rate").notNull(), // en centièmes de % : 2000 = 20 %
    stock: doublePrecision("stock"), // null = pas de suivi de stock
    attributes: jsonb("attributes").$type<Record<string, unknown>>().notNull().default({}),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("products_tenant_idx").on(t.tenantId)],
);

export const customers = pgTable(
  "customers",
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("customers_tenant_idx").on(t.tenantId)],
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
      .$type<{ byPayment: Record<string, number>; byVat: Record<string, { ht: number; tva: number; ttc: number }> }>()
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
    totalCents: integer("total_cents").notNull(),
    discountCents: integer("discount_cents").notNull().default(0),
    vatCents: integer("vat_cents").notNull(),
    extra: jsonb("extra").$type<Record<string, string>>().notNull().default({}),
    hash: text("hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("sales_tenant_number_idx").on(t.tenantId, t.number),
    index("sales_tenant_closure_idx").on(t.tenantId, t.closureId),
  ],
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
});

export const payments = pgTable("payments", {
  id: uuid("id").primaryKey().defaultRandom(),
  saleId: uuid("sale_id")
    .notNull()
    .references(() => sales.id, { onDelete: "cascade" }),
  method: text("method").notNull(),
  amountCents: integer("amount_cents").notNull(),
});
