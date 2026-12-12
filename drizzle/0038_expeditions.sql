-- GYL 12 déc. : logistique, expéditions de livraisons négoce.
CREATE TABLE IF NOT EXISTS "expeditions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "number" integer NOT NULL,
  "doc_id" uuid,
  "customer_id" uuid REFERENCES "tiers"("id") ON DELETE SET NULL,
  "customer_name" text NOT NULL,
  "transporteur" text DEFAULT '' NOT NULL,
  "suivi" text DEFAULT '' NOT NULL,
  "colis" integer DEFAULT 1 NOT NULL,
  "poids_kg" text DEFAULT '' NOT NULL,
  "date_prevue" text,
  "date_expedition" text,
  "date_livraison" text,
  "statut" text DEFAULT 'a_preparer' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "expeditions_tenant_number_idx" ON "expeditions" ("tenant_id", "number");
CREATE INDEX IF NOT EXISTS "expeditions_tenant_statut_idx" ON "expeditions" ("tenant_id", "statut");
