ALTER TABLE "customers" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "kind" text DEFAULT 'particulier' NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "closed" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "profile" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "created_by" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "updated_by" text;--> statement-breakpoint
ALTER TABLE "customers" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
UPDATE "customers" c SET "code" = 'CLI' || lpad(x.rn::text, 6, '0') FROM (SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY created_at) AS rn FROM "customers") x WHERE c.id = x.id AND c."code" IS NULL;
