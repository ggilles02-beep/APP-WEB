-- Charte Rivtek Gestion : les couleurs de catégories hors palette passent à marine, orange et leurs tons clairs (cycle par établissement, dans l'ordre d'affichage). Aucune autre donnée n'est touchée.
UPDATE categories c SET color = (ARRAY['#0e3a5f','#f28c28','#3f6f9a','#f5b36b','#8fb3d3'])[1 + ((r.rn - 1) % 5)]
FROM (SELECT id, row_number() OVER (PARTITION BY tenant_id ORDER BY position, name, id) AS rn FROM categories) r
WHERE c.id = r.id AND lower(c.color) NOT IN ('#0e3a5f','#f28c28','#3f6f9a','#f5b36b','#8fb3d3','#dcebf7','#0a1726');
