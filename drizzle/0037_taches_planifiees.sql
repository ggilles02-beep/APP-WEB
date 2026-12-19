-- GYL 12 déc. : tâches planifiées (traitements automatiques, tâches personnalisées) et leur journal.
CREATE TABLE IF NOT EXISTS "taches_planifiees" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "nom" text NOT NULL,
  "type" text NOT NULL,
  "params" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "frequence" text DEFAULT 'quotidienne' NOT NULL,
  "heure" text DEFAULT '07:00' NOT NULL,
  "jour" integer DEFAULT 1 NOT NULL,
  "pas" integer DEFAULT 1 NOT NULL,
  "actif" boolean DEFAULT true NOT NULL,
  "prochaine" text NOT NULL,
  "derniere" text,
  "dernier_statut" text,
  "dernier_message" text DEFAULT '' NOT NULL,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "taches_planifiees_due_idx" ON "taches_planifiees" ("actif", "prochaine");
CREATE TABLE IF NOT EXISTS "taches_planifiees_journal" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "tenants"("id") ON DELETE CASCADE,
  "tache_id" uuid,
  "nom" text NOT NULL,
  "debut" text NOT NULL,
  "statut" text NOT NULL,
  "message" text DEFAULT '' NOT NULL,
  "declencheur" text DEFAULT 'auto' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX IF NOT EXISTS "taches_planifiees_journal_idx" ON "taches_planifiees_journal" ("tenant_id", "created_at");
