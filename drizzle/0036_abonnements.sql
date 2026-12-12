-- GYL 12 déc. : abonnements (facturation récurrente) et relances de factures impayées.
CREATE TABLE IF NOT EXISTS "abonnements" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "customer_id" uuid REFERENCES "tiers"("id") ON DELETE SET NULL,
  "customer_name" text NOT NULL,
  "label" text DEFAULT '' NOT NULL,
  "lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "periodicite" text DEFAULT 'mensuelle' NOT NULL,
  "jour" integer DEFAULT 1 NOT NULL,
  "date_debut" text NOT NULL,
  "date_fin" text,
  "statut" text DEFAULT 'actif' NOT NULL,
  "prochaine" text NOT NULL,
  "dernier" text,
  "nb_factures" integer DEFAULT 0 NOT NULL,
  "delai_jours" integer DEFAULT 30 NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "abonnements_tenant_idx" ON "abonnements" ("tenant_id", "statut", "prochaine");
CREATE TABLE IF NOT EXISTS "abonnement_echeances" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "abonnement_id" uuid NOT NULL REFERENCES "abonnements"("id") ON DELETE CASCADE,
  "periode" text NOT NULL,
  "doc_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "abonnement_echeances_uniq" ON "abonnement_echeances" ("abonnement_id", "periode");
CREATE TABLE IF NOT EXISTS "relances_factures" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "doc_id" uuid NOT NULL,
  "niveau" integer NOT NULL,
  "date" text NOT NULL,
  "user_name" text DEFAULT '' NOT NULL,
  "objet" text DEFAULT '' NOT NULL,
  "corps" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "relances_factures_doc_idx" ON "relances_factures" ("tenant_id", "doc_id", "niveau");
