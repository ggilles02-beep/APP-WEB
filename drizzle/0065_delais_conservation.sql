-- Délai de paiement fournisseurs et anonymisation : de « Codes et longueur » vers « Délais et conservation » (données copiées, puis retirées de l'ancien emplacement).
UPDATE tenants
SET settings = jsonb_set(
  settings #- '{company,clients,delaiFournisseur}' #- '{company,clients,rgpdMois}',
  '{company,delais}',
  COALESCE(settings #> '{company,delais}', '{}'::jsonb)
    || COALESCE(jsonb_strip_nulls(jsonb_build_object(
         'delaiFournisseur', settings #> '{company,clients,delaiFournisseur}',
         'rgpdMois', settings #> '{company,clients,rgpdMois}')), '{}'::jsonb),
  true)
WHERE settings #> '{company,clients}' IS NOT NULL
  AND (settings #> '{company,clients}' ?| array['delaiFournisseur','rgpdMois']);
