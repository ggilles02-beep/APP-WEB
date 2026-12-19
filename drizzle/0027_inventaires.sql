-- GYL 10 déc. : inventaire total ou tournant ; le stock des articles de la liste est bloqué à la création (expected),
-- les mouvements faits pendant le comptage (ventes…) réajustent les quantités comptées à la validation.
ALTER TABLE "inventories" ADD COLUMN "type" text DEFAULT 'tournant' NOT NULL;
