DROP INDEX "factfourn_tenant_number_idx";--> statement-breakpoint
ALTER TABLE "annonces" ADD COLUMN "pied" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "factures_fournisseurs" ADD COLUMN "type" text DEFAULT 'facture' NOT NULL;--> statement-breakpoint
ALTER TABLE "factures_fournisseurs" ADD COLUMN "pied" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "receptions" ADD COLUMN "pied" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "factfourn_tenant_type_number_idx" ON "factures_fournisseurs" USING btree ("tenant_id","type","number");