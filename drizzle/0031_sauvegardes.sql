-- GYL 11 déc. : historique des sauvegardes de l'espace (Paramètres › Administration › Sauvegardes).
CREATE TABLE IF NOT EXISTS "sauvegardes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"origine" text NOT NULL,
	"fichier" text NOT NULL,
	"taille" integer NOT NULL,
	"empreinte" text NOT NULL,
	"destinations" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"user_name" text,
	"restauree_le" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "sauvegardes_tenant_idx" ON "sauvegardes" ("tenant_id","created_at");
