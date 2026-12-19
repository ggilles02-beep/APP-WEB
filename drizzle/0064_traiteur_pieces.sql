-- Pièces de vente (négoce) créées depuis un événement traiteur : devis et commande (l'acompte et la facture passent ensuite par la chaîne négoce).
ALTER TABLE evenements_traiteur ADD COLUMN IF NOT EXISTS devis_doc_id uuid REFERENCES pieces_vente(id) ON DELETE SET NULL;
ALTER TABLE evenements_traiteur ADD COLUMN IF NOT EXISTS commande_doc_id uuid REFERENCES pieces_vente(id) ON DELETE SET NULL;
