CREATE TABLE "sales_docs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"type" text NOT NULL,
	"number" integer NOT NULL,
	"status" text NOT NULL,
	"customer_id" uuid,
	"customer_name" text NOT NULL,
	"customer_ref" text,
	"date" text NOT NULL,
	"due_date" text,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"total_ht_cents" integer DEFAULT 0 NOT NULL,
	"total_tva_cents" integer DEFAULT 0 NOT NULL,
	"total_ttc_cents" integer DEFAULT 0 NOT NULL,
	"source_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"note" text,
	"paid_at" timestamp with time zone,
	"payment_method" text,
	"created_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "sales_docs" ADD CONSTRAINT "sales_docs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_docs" ADD CONSTRAINT "sales_docs_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."customers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sales_docs_tenant_type_number_idx" ON "sales_docs" USING btree ("tenant_id","type","number");