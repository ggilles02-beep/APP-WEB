ALTER TABLE "customers" RENAME TO "tiers";--> statement-breakpoint
ALTER TABLE "tiers" DROP CONSTRAINT "customers_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "sales" DROP CONSTRAINT "sales_customer_id_customers_id_fk";
--> statement-breakpoint
ALTER TABLE "sales_docs" DROP CONSTRAINT "sales_docs_customer_id_customers_id_fk";
--> statement-breakpoint
DROP INDEX "customers_tenant_idx";--> statement-breakpoint
ALTER TABLE "tiers" ADD COLUMN "type" text DEFAULT 'client' NOT NULL;--> statement-breakpoint
ALTER TABLE "tiers" ADD CONSTRAINT "tiers_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_id_tiers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."tiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales_docs" ADD CONSTRAINT "sales_docs_customer_id_tiers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "public"."tiers"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tiers_tenant_idx" ON "tiers" USING btree ("tenant_id","type");--> statement-breakpoint
-- Reprise des fournisseurs (jusqu'ici dans les réglages de l'entreprise) dans la table tiers. Les réglages restent intacts (copie de sécurité).
INSERT INTO "tiers" ("tenant_id", "type", "status", "kind", "code", "name", "email", "phone", "closed", "marketing_consent", "profile", "created_by", "updated_by", "created_at")
SELECT t.id, 'fournisseur', 'client', 'entreprise',
  NULLIF(f->>'code', ''), f->>'name', NULLIF(f->>'email', ''), NULLIF(f->>'phone', ''),
  COALESCE((f->>'closed')::boolean, false), COALESCE((f->>'marketing')::boolean, false),
  COALESCE(f->'profile', '{}'::jsonb)
    || jsonb_strip_nulls(jsonb_build_object('contact', NULLIF(f->>'contact', ''), 'delai', NULLIF(f->>'delai', ''))),
  NULLIF(f->>'createdBy', ''), NULLIF(f->>'updatedBy', ''),
  COALESCE(CASE WHEN f->>'createdAt' ~ '^\d{4}-\d{2}-\d{2}' THEN (f->>'createdAt')::timestamptz END, now())
FROM "tenants" t, jsonb_array_elements(CASE WHEN jsonb_typeof(t.settings->'company'->'fournisseurs') = 'array' THEN t.settings->'company'->'fournisseurs' ELSE '[]'::jsonb END) f
WHERE COALESCE(f->>'name', '') <> ''
  AND NOT EXISTS (SELECT 1 FROM "tiers" x WHERE x.tenant_id = t.id AND x.type = 'fournisseur' AND x.name = f->>'name');
