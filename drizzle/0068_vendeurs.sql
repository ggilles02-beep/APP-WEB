-- Fichier des commerciaux (vendeurs) : distinct des utilisateurs ; un utilisateur peut être rattaché à un vendeur (facultatif, un seul utilisateur par vendeur).
CREATE TABLE IF NOT EXISTS vendeurs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name text NOT NULL,
  code text NOT NULL DEFAULT '',
  active boolean NOT NULL DEFAULT true,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS vendeurs_user_uniq ON vendeurs (tenant_id, user_id) WHERE user_id IS NOT NULL;
-- Reprise de l'existant : chaque utilisateur actuel devient un vendeur rattaché (rien ne change à l'écran).
INSERT INTO vendeurs (tenant_id, name, active, user_id)
SELECT u.tenant_id, u.name, u.active, u.id FROM users u
WHERE NOT EXISTS (SELECT 1 FROM vendeurs v WHERE v.user_id = u.id);
