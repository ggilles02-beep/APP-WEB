CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"mime" text NOT NULL,
	"data" "bytea" NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "days" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"caisse_code" text NOT NULL,
	"caisse_label" text NOT NULL,
	"work_date" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"opening_fund_cents" integer DEFAULT 0 NOT NULL,
	"seller_name" text DEFAULT '' NOT NULL,
	"opened_by" text NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_by" text,
	"closed_at" timestamp with time zone,
	"sales_count" integer,
	"total_cents" integer,
	"expected_cash_cents" integer,
	"counted_cash_cents" integer,
	"note" text,
	"closure_id" uuid
);
--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "day_id" uuid;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "days" ADD CONSTRAINT "days_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "days" ADD CONSTRAINT "days_closure_id_closures_id_fk" FOREIGN KEY ("closure_id") REFERENCES "public"."closures"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "assets_tenant_kind_idx" ON "assets" USING btree ("tenant_id","kind");--> statement-breakpoint
CREATE INDEX "days_tenant_idx" ON "days" USING btree ("tenant_id","opened_at");--> statement-breakpoint
CREATE UNIQUE INDEX "days_one_open_idx" ON "days" USING btree ("tenant_id","caisse_code") WHERE status = 'open';