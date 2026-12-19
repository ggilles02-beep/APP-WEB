-- Pourboires : enregistrés à part, hors ticket, hors TVA, hors empreinte NF525. Un pourboire = un serveur, un mode (carte ou espèces), une journée.
CREATE TABLE IF NOT EXISTS pourboires (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  sale_id uuid REFERENCES sales(id) ON DELETE SET NULL,
  day_id uuid,
  work_date text NOT NULL,
  caisse_code text NOT NULL DEFAULT '',
  user_id uuid,
  user_name text NOT NULL DEFAULT '',
  method text NOT NULL,
  amount_cents integer NOT NULL CHECK (amount_cents > 0),
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS pourboires_tenant_day_idx ON pourboires (tenant_id, work_date);
