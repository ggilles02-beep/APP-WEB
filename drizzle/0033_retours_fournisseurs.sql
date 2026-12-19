-- GYL 11 déc. : pièce « Retour fournisseur » (sortie de stock, donne lieu à un avoir fournisseur). Même table que les factures et avoirs.
CREATE OR REPLACE VIEW "factures_fournisseurs" AS SELECT "id", "tenant_id", "number", "supplier", "ref_fournisseur" AS "supplier_ref", "date", "due_date", "status", "lines", "total_ht_cents", "total_tva_cents", "total_ttc_cents", "source_ids", "note", "created_by", "created_at", "paid_at", "infos", "nature" AS "type", "pied"
  FROM "pieces_achat" WHERE "nature" IN ('facture', 'retour', 'avoir_stock', 'avoir') WITH CASCADED CHECK OPTION;
--> statement-breakpoint
ALTER TABLE "pieces_achat" DROP CONSTRAINT IF EXISTS "pieces_achat_nature_check";--> statement-breakpoint
ALTER TABLE "pieces_achat" ADD CONSTRAINT "pieces_achat_nature_check" CHECK ("nature" IN ('commande', 'annonce', 'reception', 'facture', 'retour', 'avoir_stock', 'avoir'));
