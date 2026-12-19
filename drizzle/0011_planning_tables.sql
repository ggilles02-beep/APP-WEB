CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"day" text NOT NULL,
	"start" text NOT NULL,
	"duration_min" integer DEFAULT 30 NOT NULL,
	"prestataire" text DEFAULT '' NOT NULL,
	"customer_id" uuid,
	"customer_name" text DEFAULT '' NOT NULL,
	"product_id" uuid,
	"prestation" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'prevu' NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"sale_id" uuid,
	"created_by" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "table_tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"table_code" text NOT NULL,
	"covers" integer,
	"lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"discount_cents" integer DEFAULT 0 NOT NULL,
	"customer_id" uuid,
	"extra" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"total_cents" integer DEFAULT 0 NOT NULL,
	"opened_by" text DEFAULT '' NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_tickets" ADD CONSTRAINT "table_tickets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "appointments_tenant_day_idx" ON "appointments" USING btree ("tenant_id","day");--> statement-breakpoint
CREATE UNIQUE INDEX "table_tickets_tenant_table_idx" ON "table_tickets" USING btree ("tenant_id","table_code");