-- Ordres de fabrication (métiers de la bouche) : produire un article depuis sa fiche technique, avec mouvements de stock à la fin.
CREATE TABLE IF NOT EXISTS ordres_fabrication (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  number text NOT NULL,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  quantite double precision NOT NULL DEFAULT 1,
  statut text NOT NULL DEFAULT 'lance',
  date_prevue text NOT NULL,
  quantite_produite double precision,
  pertes double precision NOT NULL DEFAULT 0,
  note text NOT NULL DEFAULT '',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  termine_le timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS ordres_fabrication_number_idx ON ordres_fabrication (tenant_id, number);
