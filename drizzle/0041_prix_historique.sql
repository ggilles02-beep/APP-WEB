CREATE TABLE IF NOT EXISTS "prix_historique" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "product_id" uuid NOT NULL REFERENCES "products"("id") ON DELETE CASCADE,
  "date_effet" timestamp with time zone NOT NULL DEFAULT now(),
  "pa_fiche" integer,
  "pr_fiche" integer,
  "dernier_pa" integer,
  "dernier_pr" integer,
  "pmp_pa" integer,
  "source" text NOT NULL DEFAULT '',
  "ref" text NOT NULL DEFAULT '',
  "reconstitue" boolean NOT NULL DEFAULT false,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "prix_historique_produit_date_idx" ON "prix_historique" ("tenant_id", "product_id", "date_effet");
