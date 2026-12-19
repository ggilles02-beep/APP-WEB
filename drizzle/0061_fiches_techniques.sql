-- Fiches techniques (métiers de la bouche) : recette d'un article fabriqué, ses lignes d'ingrédients et son coût de revient.
CREATE TABLE IF NOT EXISTS fiches_techniques (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  rendement double precision NOT NULL DEFAULT 1,
  unite_rendement text NOT NULL DEFAULT 'portion',
  perte_pct double precision NOT NULL DEFAULT 0,
  minutes integer NOT NULL DEFAULT 0,
  taux_horaire_cents integer NOT NULL DEFAULT 0,
  frais_cents integer NOT NULL DEFAULT 0,
  marge_cible_pct double precision,
  cout_enregistre_cents integer NOT NULL DEFAULT 0,
  enregistre_le timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS fiches_techniques_produit_idx ON fiches_techniques (product_id);
CREATE TABLE IF NOT EXISTS fiche_lignes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  fiche_id uuid NOT NULL REFERENCES fiches_techniques(id) ON DELETE CASCADE,
  ingredient_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  qte double precision NOT NULL DEFAULT 0,
  unite text NOT NULL DEFAULT '',
  position integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS fiche_lignes_fiche_idx ON fiche_lignes (fiche_id);
CREATE INDEX IF NOT EXISTS fiche_lignes_ingredient_idx ON fiche_lignes (ingredient_id);
-- Les espaces de restauration existants voient le module (désactivable dans Paramètres).
UPDATE tenants SET settings = jsonb_set(settings, '{modules,recettes}', 'true'::jsonb, true) WHERE metier = 'restauration' AND settings -> 'modules' IS NOT NULL AND settings -> 'modules' -> 'recettes' IS NULL;
