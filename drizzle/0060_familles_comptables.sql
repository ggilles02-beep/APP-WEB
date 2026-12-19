-- Familles comptables des articles : comptes de ventes, d'achats et de TVA proposés pour l'article rattaché.
CREATE TABLE IF NOT EXISTS familles_comptables (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  code text NOT NULL,
  label text NOT NULL,
  compte_vente text NOT NULL DEFAULT '',
  compte_achat text NOT NULL DEFAULT '',
  compte_tva_vente text NOT NULL DEFAULT '',
  compte_tva_achat text NOT NULL DEFAULT '',
  compte_stock text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS familles_comptables_code_idx ON familles_comptables (tenant_id, code);
