-- C5 de l'audit : la base de test est réservée aux espaces de démonstration (comptes demo-*@caisse.test).
UPDATE "tenants" SET "settings" = jsonb_set("settings", '{company}', coalesce("settings"->'company', '{}'::jsonb) || '{"espaceDemo": true}'::jsonb)
WHERE EXISTS (SELECT 1 FROM "users" u WHERE u."tenant_id" = "tenants"."id" AND u."email" LIKE 'demo-%@caisse.test');
