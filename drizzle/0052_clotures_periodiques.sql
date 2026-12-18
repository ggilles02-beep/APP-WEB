CREATE TABLE IF NOT EXISTS "clotures_periodiques" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "type" text NOT NULL,
  "periode" text NOT NULL,
  "nb_tickets" integer NOT NULL,
  "ventes_cents" bigint NOT NULL,
  "annulations_cents" bigint NOT NULL,
  "total_cents" bigint NOT NULL,
  "grand_total_cents" bigint NOT NULL,
  "totals" jsonb NOT NULL,
  "prev_hash" text NOT NULL DEFAULT '',
  "hash" text NOT NULL,
  "created_by" text NOT NULL DEFAULT '',
  "created_at" timestamp with time zone NOT NULL DEFAULT now()
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "clotures_periodiques_periode_idx" ON "clotures_periodiques" ("tenant_id", "type", "periode");
