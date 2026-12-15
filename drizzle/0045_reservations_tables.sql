CREATE TABLE IF NOT EXISTS "reservations_tables" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "table_code" text NOT NULL,
  "day" text NOT NULL,
  "heure" text NOT NULL,
  "covers" integer DEFAULT 2 NOT NULL,
  "nom" text DEFAULT '' NOT NULL,
  "telephone" text DEFAULT '' NOT NULL,
  "customer_id" uuid,
  "note" text DEFAULT '' NOT NULL,
  "status" text DEFAULT 'prevue' NOT NULL,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "reservations_tables_tenant_day_idx" ON "reservations_tables" ("tenant_id","day");
