ALTER TABLE "purchase_orders" ADD COLUMN "pied" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "sales_docs" ADD COLUMN "pied" jsonb DEFAULT '{}'::jsonb NOT NULL;