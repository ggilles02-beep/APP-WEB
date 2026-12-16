UPDATE "pieces_vente" SET "infos" = COALESCE("infos", '{}'::jsonb) || '{"origine":"negoce"}'::jsonb WHERE NOT (COALESCE("infos", '{}'::jsonb) ? 'origine');
