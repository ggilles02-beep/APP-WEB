-- Mobilité (commande sur tablette, restauration) : bons envoyés à la cuisine et au bar.
CREATE TABLE IF NOT EXISTS mobilite_bons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  table_code text NOT NULL,
  poste text NOT NULL,
  lines jsonb NOT NULL DEFAULT '[]'::jsonb,
  sent_by text NOT NULL DEFAULT '',
  sent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'nouveau',
  ready_at timestamptz
);
CREATE INDEX IF NOT EXISTS mobilite_bons_tenant_idx ON mobilite_bons (tenant_id, status, sent_at);
UPDATE tenants SET settings = jsonb_set(settings, '{modules,mobilite}', 'true'::jsonb, true) WHERE metier = 'restauration' AND settings -> 'modules' IS NOT NULL AND settings -> 'modules' -> 'mobilite' IS NULL;
