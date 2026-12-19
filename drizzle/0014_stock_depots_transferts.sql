CREATE TABLE "stock_depots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"depot" text NOT NULL,
	"qty" double precision DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transferts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"depot_from" text NOT NULL,
	"depot_to" text NOT NULL,
	"status" text NOT NULL,
	"lines" jsonb NOT NULL,
	"note" text,
	"created_by" text,
	"emis_le" timestamp with time zone,
	"emis_par" text,
	"recu_le" timestamp with time zone,
	"recu_par" text,
	"facture_number" integer,
	"facture_le" timestamp with time zone,
	"facture_par" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "piece" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "motif" text;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD COLUMN "etablissement" text;--> statement-breakpoint
ALTER TABLE "stock_depots" ADD CONSTRAINT "stock_depots_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_depots" ADD CONSTRAINT "stock_depots_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transferts" ADD CONSTRAINT "transferts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_depots_unq" ON "stock_depots" USING btree ("tenant_id","product_id","depot");--> statement-breakpoint
CREATE UNIQUE INDEX "transferts_tenant_number_idx" ON "transferts" USING btree ("tenant_id","number");