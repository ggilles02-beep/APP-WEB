-- Traiteur (métiers de la bouche) : événements avec devis, bon de production et liste de courses.
CREATE TABLE IF NOT EXISTS evenements_traiteur (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  number text NOT NULL,
  nom text NOT NULL,
  client_id uuid REFERENCES tiers(id) ON DELETE SET NULL,
  date_evenement text NOT NULL,
  convives integer NOT NULL DEFAULT 0,
  statut text NOT NULL DEFAULT 'devis',
  note text NOT NULL DEFAULT '',
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS evenements_traiteur_number_idx ON evenements_traiteur (tenant_id, number);
CREATE TABLE IF NOT EXISTS evenement_lignes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  evenement_id uuid NOT NULL REFERENCES evenements_traiteur(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qte double precision NOT NULL DEFAULT 1,
  prix_cents integer NOT NULL DEFAULT 0,
  position integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS evenement_lignes_evt_idx ON evenement_lignes (evenement_id);
