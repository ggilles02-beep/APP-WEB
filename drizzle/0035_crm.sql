-- GYL 12 déc. : CRM (interactions, opportunités du pipeline, tâches et rappels).
CREATE TABLE IF NOT EXISTS "crm_interactions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "customer_id" uuid NOT NULL REFERENCES "tiers"("id") ON DELETE CASCADE,
  "kind" text DEFAULT 'note' NOT NULL,
  "subject" text DEFAULT '' NOT NULL,
  "body" text DEFAULT '' NOT NULL,
  "user_name" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_interactions_cust_idx" ON "crm_interactions" ("tenant_id", "customer_id", "created_at");
CREATE TABLE IF NOT EXISTS "crm_opportunites" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "customer_id" uuid NOT NULL REFERENCES "tiers"("id") ON DELETE CASCADE,
  "title" text NOT NULL,
  "etape" text DEFAULT 'Nouveau' NOT NULL,
  "montant_cents" integer DEFAULT 0 NOT NULL,
  "probabilite" integer DEFAULT 10 NOT NULL,
  "close_date" text,
  "owner" text DEFAULT '' NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_opportunites_tenant_idx" ON "crm_opportunites" ("tenant_id", "etape");
CREATE TABLE IF NOT EXISTS "crm_taches" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "customer_id" uuid REFERENCES "tiers"("id") ON DELETE CASCADE,
  "opportunite_id" uuid REFERENCES "crm_opportunites"("id") ON DELETE SET NULL,
  "title" text NOT NULL,
  "due_date" text NOT NULL,
  "assigned" text DEFAULT '' NOT NULL,
  "done" boolean DEFAULT false NOT NULL,
  "done_at" timestamp with time zone,
  "auto_key" text,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "crm_taches_tenant_idx" ON "crm_taches" ("tenant_id", "done", "due_date");
CREATE UNIQUE INDEX IF NOT EXISTS "crm_taches_auto_idx" ON "crm_taches" ("tenant_id", "auto_key") WHERE "auto_key" IS NOT NULL AND "done" = false;
