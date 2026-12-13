CREATE TABLE IF NOT EXISTS "caisse_compteurs" (
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "caisse" text NOT NULL,
  "last_number" integer NOT NULL DEFAULT 0,
  "last_hash" text NOT NULL DEFAULT '',
  PRIMARY KEY ("tenant_id", "caisse")
);--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "caisse" text NOT NULL DEFAULT '';--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "caisse_number" integer;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN IF NOT EXISTS "prev_hash" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "sales_tenant_caisse_number_idx" ON "sales" ("tenant_id", "caisse", "caisse_number");
