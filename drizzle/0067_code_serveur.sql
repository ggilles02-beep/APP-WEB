-- Code serveur (4 à 6 chiffres) : permet de changer de serveur sur une tablette déjà connectée (Mobilité, restauration).
ALTER TABLE users ADD COLUMN IF NOT EXISTS pin_hash text;
