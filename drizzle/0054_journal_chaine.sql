CREATE TABLE IF NOT EXISTS "journal_chaine" (
  "tenant_id" uuid PRIMARY KEY REFERENCES "tenants"("id") ON DELETE CASCADE,
  "last_number" integer NOT NULL DEFAULT 0,
  "last_hash" text NOT NULL DEFAULT ''
);--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "seq" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "prev_hash" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN IF NOT EXISTS "hash" text;
