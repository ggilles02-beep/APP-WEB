CREATE TABLE IF NOT EXISTS "reservations_clients" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "number" integer NOT NULL,
  "customer_id" uuid REFERENCES "tiers"("id") ON DELETE SET NULL,
  "customer_name" text NOT NULL,
  "lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_cents" integer DEFAULT 0 NOT NULL,
  "arrhes_cents" integer DEFAULT 0 NOT NULL,
  "arrhes_reglement" text,
  "arrhes_sort" text,
  "retrait_le" text NOT NULL,
  "status" text DEFAULT 'active' NOT NULL,
  "caisse_code" text,
  "sale_id" uuid,
  "note" text,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "reservations_clients_num_idx" ON "reservations_clients" ("tenant_id", "number");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "reservations_clients_statut_idx" ON "reservations_clients" ("tenant_id", "status");
--> statement-breakpoint
ALTER TABLE "operations_caisse" ADD COLUMN IF NOT EXISTS "reservation_id" uuid;
