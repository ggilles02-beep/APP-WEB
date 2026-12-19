-- GYL 10 déc. : Administration › Caisses connectées. Chaque poste (caisse ou borne de prix) signale sa présence.
CREATE TABLE IF NOT EXISTS "caisses_connexions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
	"poste" text NOT NULL,
	"type" text DEFAULT 'caisse' NOT NULL,
	"caisse_code" text NOT NULL,
	"user_name" text,
	"appareil" text,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "caisses_connexions_poste_idx" ON "caisses_connexions" ("tenant_id","poste");
