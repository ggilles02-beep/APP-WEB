-- GYL 11 déc. : sauvegardes chiffrées (AES-256-GCM, clé dérivée d'une phrase secrète par scrypt).
ALTER TABLE "sauvegardes" ADD COLUMN IF NOT EXISTS "chiffree" boolean DEFAULT false NOT NULL;
