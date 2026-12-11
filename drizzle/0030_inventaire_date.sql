-- GYL 11 déc. : date de l'inventaire choisie à la création (AAAA-MM-JJ).
ALTER TABLE "inventories" ADD COLUMN IF NOT EXISTS "date_inventaire" text;
