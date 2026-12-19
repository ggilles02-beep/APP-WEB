-- Temps de service par défaut d'un article (restauration) : champ ajouté aux articles des espaces restauration existants.
UPDATE tenants SET settings = jsonb_set(settings, '{productFields}', (settings -> 'productFields') || '[{"key":"temps","type":"select","label":"Temps de service","options":["Avec la commande","Entrée","Plat","Dessert","Temps 4"]}]'::jsonb, true)
WHERE metier = 'restauration' AND jsonb_typeof(settings -> 'productFields') = 'array' AND NOT (settings -> 'productFields') @> '[{"key":"temps"}]'::jsonb;
