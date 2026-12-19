UPDATE "pieces_vente" SET "infos" = COALESCE("infos", '{}'::jsonb) || '{"origine":"caisse"}'::jsonb WHERE "nature" = 'devis' AND "note" = 'Devis établi depuis la caisse' AND NOT (COALESCE("infos", '{}'::jsonb) ? 'origine');
--> statement-breakpoint
UPDATE "pieces_vente" SET "infos" = COALESCE("infos", '{}'::jsonb) || '{"origine":"negoce"}'::jsonb WHERE "nature" = 'devis' AND NOT (COALESCE("infos", '{}'::jsonb) ? 'origine');
