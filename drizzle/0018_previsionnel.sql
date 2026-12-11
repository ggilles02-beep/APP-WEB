CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"annee" integer NOT NULL,
	"scenario" text DEFAULT 'realiste' NOT NULL,
	"etablissement" text DEFAULT '' NOT NULL,
	"axe" text DEFAULT 'global' NOT NULL,
	"cle" text DEFAULT '' NOT NULL,
	"indicateur" text NOT NULL,
	"mois" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "charges" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"libelle" text NOT NULL,
	"categorie" text NOT NULL,
	"nature" text DEFAULT 'fixe' NOT NULL,
	"montant_cents" integer DEFAULT 0 NOT NULL,
	"pct" double precision DEFAULT 0 NOT NULL,
	"periodicite" text DEFAULT 'mensuel' NOT NULL,
	"mois_debut" text,
	"mois_fin" text,
	"tva_rate" integer DEFAULT 0 NOT NULL,
	"etablissement" text DEFAULT '' NOT NULL,
	"actif" boolean DEFAULT true NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "charges_reelles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"charge_id" uuid NOT NULL,
	"mois" text NOT NULL,
	"montant_cents" integer NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "factures_fournisseurs" ADD COLUMN "paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges" ADD CONSTRAINT "charges_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges_reelles" ADD CONSTRAINT "charges_reelles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "charges_reelles" ADD CONSTRAINT "charges_reelles_charge_id_charges_id_fk" FOREIGN KEY ("charge_id") REFERENCES "public"."charges"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budgets_unq" ON "budgets" USING btree ("tenant_id","annee","scenario","etablissement","axe","cle","indicateur");--> statement-breakpoint
CREATE UNIQUE INDEX "charges_reelles_unq" ON "charges_reelles" USING btree ("tenant_id","charge_id","mois");