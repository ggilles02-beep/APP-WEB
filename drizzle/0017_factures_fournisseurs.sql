CREATE TABLE "factures_fournisseurs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"supplier" text NOT NULL,
	"supplier_ref" text,
	"date" text NOT NULL,
	"due_date" text,
	"status" text DEFAULT 'a_payer' NOT NULL,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total_ht_cents" integer DEFAULT 0 NOT NULL,
	"total_tva_cents" integer DEFAULT 0 NOT NULL,
	"total_ttc_cents" integer DEFAULT 0 NOT NULL,
	"source_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"created_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "factures_fournisseurs" ADD CONSTRAINT "factures_fournisseurs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "factfourn_tenant_number_idx" ON "factures_fournisseurs" USING btree ("tenant_id","number");