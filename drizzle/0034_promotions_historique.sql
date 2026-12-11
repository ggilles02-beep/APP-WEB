-- GYL 11 déc. : trace des modifications d'une promotion (qui, quand, avant / après).
ALTER TABLE "promotions" ADD COLUMN IF NOT EXISTS "historique" jsonb DEFAULT '[]'::jsonb NOT NULL;
