-- Restaure les couleurs d'origine des catégories des exemples (écrasées par l'ancienne 0058, annulée) : seulement celles encore sur une couleur de la palette.
UPDATE categories c SET color = v.col FROM (VALUES ('Vêtements','#6366f1'),('Accessoires','#f59e0b'),('Épicerie fine','#10b981'),('Plats','#ef4444'),('Boissons','#3b82f6'),('Desserts','#ec4899'),('Prestations','#8b5cf6'),('Produits','#14b8a6')) AS v(nom, col)
WHERE c.name = v.nom AND lower(c.color) IN ('#0e3a5f','#f28c28','#3f6f9a','#f5b36b','#8fb3d3');
