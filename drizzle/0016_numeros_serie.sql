CREATE TABLE "numeros_serie" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"numero" text NOT NULL,
	"statut" text DEFAULT 'stock' NOT NULL,
	"depot" text,
	"sale_id" uuid,
	"customer_id" uuid,
	"historique" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "numeros_serie" ADD CONSTRAINT "numeros_serie_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "numeros_serie" ADD CONSTRAINT "numeros_serie_product_id_products_id_fk" FOREIGN KEY ("product_id") REFERENCES "public"."products"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "numeros_serie_unq" ON "numeros_serie" USING btree ("tenant_id","product_id","numero");--> statement-breakpoint
CREATE INDEX "numeros_serie_num_idx" ON "numeros_serie" USING btree ("tenant_id","numero");