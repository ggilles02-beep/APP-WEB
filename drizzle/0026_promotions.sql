-- GYL 10 déc. : promotions de la vente détail (niveau C). La règle (type, cible, jours, heures, établissements, clients, cumul, plafond) est en jsonb.
CREATE TABLE "promotions" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "public"."tenants"("id") ON DELETE cascade,
  "number" integer NOT NULL,
  "nom" text NOT NULL,
  "actif" boolean DEFAULT true NOT NULL,
  "debut" text,
  "fin" text,
  "regle" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "created_by" text,
  "updated_at" timestamp with time zone,
  "updated_by" text
);--> statement-breakpoint
CREATE UNIQUE INDEX "promotions_tenant_number_idx" ON "promotions" USING btree ("tenant_id","number");--> statement-breakpoint
-- Promotions appliquées à une ligne de ticket : [{id, n, nom, cents}] (comprises dans discount_cents).
ALTER TABLE "sale_lines" ADD COLUMN "promos" jsonb;
