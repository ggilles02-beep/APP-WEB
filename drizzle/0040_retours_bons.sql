-- C7 de l'audit : retour client (avec ou sans contrôle du ticket) et bons d'avoir avec numéro, solde et validité.
CREATE TABLE IF NOT EXISTS "bons" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "code" text NOT NULL,
  "kind" text NOT NULL DEFAULT 'avoir',
  "initial_cents" integer NOT NULL,
  "balance_cents" integer NOT NULL,
  "expires" text,
  "origine" text NOT NULL DEFAULT '',
  "created_by" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bons_tenant_code_idx" ON "bons" ("tenant_id", "code");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "retours_clients" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "number" integer NOT NULL,
  "sale_id" uuid REFERENCES "sales"("id") ON DELETE SET NULL,
  "sale_number" integer,
  "mode" text NOT NULL DEFAULT 'controle',
  "lines" jsonb NOT NULL DEFAULT '[]'::jsonb,
  "total_cents" integer NOT NULL DEFAULT 0,
  "bon_code" text,
  "motif" text NOT NULL DEFAULT '',
  "user_name" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "retours_clients_tenant_number_idx" ON "retours_clients" ("tenant_id", "number");
