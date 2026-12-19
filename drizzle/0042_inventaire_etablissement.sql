ALTER TABLE "inventories" ADD COLUMN IF NOT EXISTS "etablissement" text;--> statement-breakpoint
ALTER TABLE "inventories" ADD COLUMN IF NOT EXISTS "depot" text;
