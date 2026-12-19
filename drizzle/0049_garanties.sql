ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "garantie_mois" integer;
--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "garantie_debut" text;
--> statement-breakpoint
ALTER TABLE "sale_lines" ADD COLUMN IF NOT EXISTS "garantie_fin" text;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sale_lines_garantie_fin_idx" ON "sale_lines" ("garantie_fin");
