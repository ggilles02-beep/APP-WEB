-- GYL 10 déc. : opérations de caisse (bon d'achat, entrée ou sortie d'espèces…), chacune liée à un mode de paiement.
CREATE TABLE IF NOT EXISTS "operations_caisse" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
	"day_id" uuid,
	"caisse_code" text NOT NULL,
	"operation" text NOT NULL,
	"label" text NOT NULL,
	"sens" text NOT NULL,
	"mode" text NOT NULL,
	"reglement" text NOT NULL,
	"amount_cents" integer NOT NULL,
	"commentaire" text,
	"user_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "operations_caisse_day_idx" ON "operations_caisse" ("tenant_id","day_id");
