ALTER TABLE "sales_docs" RENAME TO "pieces_vente";--> statement-breakpoint
ALTER TABLE "pieces_vente" RENAME COLUMN "type" TO "nature";--> statement-breakpoint
ALTER TABLE "pieces_vente" DROP CONSTRAINT "sales_docs_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "pieces_vente" DROP CONSTRAINT "sales_docs_customer_id_tiers_id_fk";
--> statement-breakpoint
DROP INDEX "sales_docs_tenant_type_number_idx";--> statement-breakpoint
ALTER TABLE "pieces_vente" ADD CONSTRAINT "pieces_vente_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pieces_vente" ADD CONSTRAINT "pieces_vente_customer_id_tiers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."tiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "pieces_vente_tenant_nature_number_idx" ON "pieces_vente" USING btree ("tenant_id","nature","number");--> statement-breakpoint
ALTER INDEX IF EXISTS "sales_docs_pkey" RENAME TO "pieces_vente_pkey";--> statement-breakpoint
-- GYL 10 déc. : toutes les pièces d'achat dans une table mère « pieces_achat » (colonne nature).
-- Les anciens noms restent des vues filtrées sur la nature, modifiables, pour que les écrans existants continuent de marcher.
CREATE TABLE "pieces_achat" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "tenant_id" uuid NOT NULL REFERENCES "public"."tenants"("id") ON DELETE cascade,
  "nature" text NOT NULL,
  "number" integer NOT NULL,
  "supplier" text NOT NULL,
  "status" text,
  "ref_fournisseur" text,
  "order_id" uuid REFERENCES "pieces_achat"("id") ON DELETE set null,
  "annonce_id" uuid,
  "date" text,
  "expected_date" text,
  "due_date" text,
  "note" text,
  "lines" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "total_ht_cents" integer DEFAULT 0 NOT NULL,
  "total_tva_cents" integer DEFAULT 0 NOT NULL,
  "total_ttc_cents" integer DEFAULT 0 NOT NULL,
  "source_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "pied" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "infos" jsonb DEFAULT '{}'::jsonb NOT NULL,
  "revient" jsonb,
  "paid_at" timestamp with time zone,
  "created_by" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone,
  CONSTRAINT "pieces_achat_nature_check" CHECK ("nature" IN ('commande', 'annonce', 'reception', 'facture', 'avoir_stock', 'avoir'))
);--> statement-breakpoint
CREATE UNIQUE INDEX "pieces_achat_tenant_nature_number_idx" ON "pieces_achat" USING btree ("tenant_id", "nature", "number");--> statement-breakpoint
CREATE INDEX "pieces_achat_order_idx" ON "pieces_achat" USING btree ("order_id");--> statement-breakpoint
INSERT INTO "pieces_achat" ("id", "tenant_id", "nature", "number", "supplier", "status", "expected_date", "note", "lines", "pied", "infos", "created_by", "created_at", "updated_at")
  SELECT "id", "tenant_id", 'commande', "number", "supplier", "status", "expected_date", "note", "lines", "pied", "infos", "created_by", "created_at", "updated_at" FROM "purchase_orders";--> statement-breakpoint
INSERT INTO "pieces_achat" ("id", "tenant_id", "nature", "number", "supplier", "status", "ref_fournisseur", "order_id", "expected_date", "note", "lines", "pied", "infos", "created_by", "created_at")
  SELECT "id", "tenant_id", 'annonce', "number", "supplier", "status", "reference", "order_id", "expected_date", "note", "lines", "pied", "infos", "created_by", "created_at" FROM "annonces";--> statement-breakpoint
INSERT INTO "pieces_achat" ("id", "tenant_id", "nature", "number", "supplier", "ref_fournisseur", "order_id", "annonce_id", "lines", "pied", "infos", "revient", "created_by", "created_at")
  SELECT "id", "tenant_id", 'reception', "number", "supplier", "delivery_note", "order_id", "annonce_id", "lines", "pied", "infos", "revient", "created_by", "created_at" FROM "receptions";--> statement-breakpoint
INSERT INTO "pieces_achat" ("id", "tenant_id", "nature", "number", "supplier", "status", "ref_fournisseur", "date", "due_date", "note", "lines", "total_ht_cents", "total_tva_cents", "total_ttc_cents", "source_ids", "pied", "infos", "paid_at", "created_by", "created_at")
  SELECT "id", "tenant_id", "type", "number", "supplier", "status", "supplier_ref", "date", "due_date", "note", "lines", "total_ht_cents", "total_tva_cents", "total_ttc_cents", "source_ids", "pied", "infos", "paid_at", "created_by", "created_at" FROM "factures_fournisseurs";--> statement-breakpoint
DROP TABLE "receptions";--> statement-breakpoint
DROP TABLE "annonces";--> statement-breakpoint
DROP TABLE "factures_fournisseurs";--> statement-breakpoint
DROP TABLE "purchase_orders";--> statement-breakpoint
CREATE VIEW "purchase_orders" AS SELECT "id", "tenant_id", "nature", "number", "supplier", "status", "expected_date", "note", "lines", "created_by", "created_at", "updated_at", "pied", "infos"
  FROM "pieces_achat" WHERE "nature" = 'commande' WITH CASCADED CHECK OPTION;--> statement-breakpoint
CREATE VIEW "annonces" AS SELECT "id", "tenant_id", "nature", "number", "order_id", "supplier", "ref_fournisseur" AS "reference", "expected_date", "status", "lines", "note", "created_by", "created_at", "infos", "pied"
  FROM "pieces_achat" WHERE "nature" = 'annonce' WITH CASCADED CHECK OPTION;--> statement-breakpoint
CREATE VIEW "receptions" AS SELECT "id", "tenant_id", "nature", "number", "order_id", "supplier", "ref_fournisseur" AS "delivery_note", "lines", "created_by", "created_at", "annonce_id", "infos", "pied", "revient"
  FROM "pieces_achat" WHERE "nature" = 'reception' WITH CASCADED CHECK OPTION;--> statement-breakpoint
CREATE VIEW "factures_fournisseurs" AS SELECT "id", "tenant_id", "number", "supplier", "ref_fournisseur" AS "supplier_ref", "date", "due_date", "status", "lines", "total_ht_cents", "total_tva_cents", "total_ttc_cents", "source_ids", "note", "created_by", "created_at", "paid_at", "infos", "nature" AS "type", "pied"
  FROM "pieces_achat" WHERE "nature" IN ('facture', 'avoir_stock', 'avoir') WITH CASCADED CHECK OPTION;--> statement-breakpoint
ALTER VIEW "purchase_orders" ALTER COLUMN "nature" SET DEFAULT 'commande';--> statement-breakpoint
ALTER VIEW "purchase_orders" ALTER COLUMN "status" SET DEFAULT 'brouillon';--> statement-breakpoint
ALTER VIEW "annonces" ALTER COLUMN "nature" SET DEFAULT 'annonce';--> statement-breakpoint
ALTER VIEW "annonces" ALTER COLUMN "status" SET DEFAULT 'annoncee';--> statement-breakpoint
ALTER VIEW "receptions" ALTER COLUMN "nature" SET DEFAULT 'reception';--> statement-breakpoint
ALTER VIEW "factures_fournisseurs" ALTER COLUMN "type" SET DEFAULT 'facture';--> statement-breakpoint
ALTER VIEW "factures_fournisseurs" ALTER COLUMN "status" SET DEFAULT 'a_payer';--> statement-breakpoint
-- Console de requêtes : la nouvelle table suit les mêmes règles (une entreprise à la fois), les vues lisent avec les droits de l'appelant.
DO $$
BEGIN
  ALTER TABLE "pieces_achat" ENABLE ROW LEVEL SECURITY;
  BEGIN
    ALTER VIEW "purchase_orders" SET (security_invoker = true);
    ALTER VIEW "annonces" SET (security_invoker = true);
    ALTER VIEW "receptions" SET (security_invoker = true);
    ALTER VIEW "factures_fournisseurs" SET (security_invoker = true);
  EXCEPTION WHEN others THEN NULL;
  END;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'caisse_requetes') THEN
    EXECUTE 'CREATE POLICY requetes_entreprise ON "pieces_achat" TO caisse_requetes USING (tenant_id = requetes_entreprise()) WITH CHECK (tenant_id = requetes_entreprise())';
    EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON "pieces_achat" TO caisse_requetes';
    IF EXISTS (SELECT 1 FROM pg_class WHERE relname = 'receptions' AND 'security_invoker=true' = ANY (reloptions)) THEN
      EXECUTE 'GRANT SELECT, INSERT, UPDATE, DELETE ON "purchase_orders", "annonces", "receptions", "factures_fournisseurs" TO caisse_requetes';
    END IF;
  END IF;
EXCEPTION WHEN insufficient_privilege OR invalid_grant_operation THEN NULL;
END $$;
