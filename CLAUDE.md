# CLAUDE.md — règles de travail du projet Caisse Pro

Ce fichier est lu au début de chaque session. Les règles ci-dessous viennent de GYL (porteur du projet).
En cas de conflit entre ces règles et une demande, **demander à GYL** avant d'agir.
GYL ajoute des règles au fil du travail : les reporter ici et dans la mémoire du projet.

## 1. Communication

- Écrire en **français** et **tutoyer** GYL.
- Réponses courtes : le résultat d'abord, puis ce qu'il faut décider. Pas de jargon inutile.
- Proposer un plan par étapes avant un gros chantier (hors connexion, NF525, licences…).

## 1 bis. Méthode de travail (obligatoire)

1. **Avant toute modification** : faire un audit des fonctions liées (qui appelle quoi, écrans,
   tables, tests touchés) et le résumer en quelques lignes.
2. **Avant de dire « terminé »** :
   - lancer les tests concernés (et le contrôle de types `npm run lint`) ;
   - faire les vérifications d'écran de la section 3 (captures jointes) ;
   - **sauvegarder** : commit et push sur la branche de travail ;
   - **écrire dans la mémoire du projet** ce qui a été fait et décidé.
3. **À chaque arrêt de conversation** : faire un récapitulatif (fait, en cours, reste à faire,
   décisions attendues) et l'enregistrer dans la mémoire du projet.
4. **Le travail ne s'arrête JAMAIS (règle de GYL, répétée le 18 déc.)** : on enchaîne les étapes sans
   finir son tour et sans attendre. Un bilan court à chaque étape terminée, puis l'étape suivante
   tout de suite. On ne s'arrête que sur une vraie décision qui appartient à GYL : poser la carte
   de décision et continuer le reste en parallèle.
5. **Cohérence avant « terminé » (règle de GYL, 18 déc.)** : (a) relire la demande mot à mot et
   vérifier chaque point ; (b) vérifier les libellés (onglets, titres, en-têtes, entrées de menu) :
   ils disent ce que fait l'écran et sont identiques dans le menu, le guide, les tests et les autres
   écrans ; (c) regarder soi-même les captures en 1366 et en 1920 avant de les annoncer, le test
   automatique ne suffit pas ; (d) vérifier la cohérence entre écrans : mêmes noms, mêmes
   emplacements, mêmes largeurs, mêmes icônes et couleurs. Ne jamais annoncer « rien de coupé » sans
   l'avoir vu.

## 2. Ce qu'on ne fait jamais sans accord écrit de GYL

- **Fusionner dans `main`** : interdit. On travaille sur des branches `claude/…`, PR en brouillon.
- **NF525** : ne rien modifier à la chaîne d'empreintes, à la numérotation des tickets, aux clôtures,
  aux annulations ni aux clés internes des modes de paiement. Une vente validée n'est jamais modifiée
  (correction = annulation + nouveau ticket).
- Toucher à la production, supprimer en masse, envoyer un message hors du projet.
- **Modifier ce qui fonctionne déjà correctement** : tout changement global de CSS se fait avec
  captures avant/après, et on annule ce qui dégrade un écran déjà bon.

## 3. Écrans : vérifications obligatoires avant de rendre le travail

Pour tout écran, filtre, liste, fenêtre ou fiche créé ou modifié :

1. **Alignement** : libellés, champs, cases et boutons sur la même ligne, mêmes hauteurs, bas alignés,
   rien qui déborde.
2. **Aucun texte coupé ou tronqué** : champs, listes déroulantes, boutons, onglets, en-têtes de colonnes.
3. Vérifié en **1366 × 768 et 1920 × 1080**, avec une **capture jointe** à la réponse.
4. **Une seule page, sans défiler** pour les écrans de gestion et de paramétrage : colonnes côte à côte,
   défilement interne des listes (`ZoneAjustee`).

## 4. Densité serrée (dès la première version, sans qu'on le redemande)

- Barres de filtres : **une seule ligne**, libellé **à gauche** du champ, champs à leur taille
  (selects ≤ 12rem, dates 8,5rem), barre à la largeur de son contenu. Utiliser `form.row` / `.filtres`.
  Pas de bouton « Filtrer » : filtrage automatique.
- Tailles : champs 28 px (24 px dans les grilles de saisie), libellés .82rem, onglets 28 px, cases 16 px,
  rubriques du menu gauche 30 px.
- Listes : tableau sur **toute la largeur**, hauteur ajustée à l'écran, en-tête collant, lignes basses
  sans retour à la ligne, pas de vide à droite.
- **Pas de phrase d'aide** sous les titres ni de texte explicatif.
- Numéros de ligne : à l'écran seulement, jamais à l'impression, en PDF, en Excel ni sur les documents.

## 5. Ergonomie

- **Serrer toutes les fenêtres (GYL, 18 déc., « dernière fois »)** : fenêtres, fiches et écrans sont serrés
  partout où c'est nécessaire. **Valeur courte = champ court** (code postal, pays, forme juridique,
  capital, préfixe, nombre, durée, taux, date, heure…) : jamais de champ étiré sur toute la colonne ;
  champ long seulement pour une valeur longue (adresse, libellé, e-mail). Largeurs par type de champ
  dans le bloc « valeur courte = champ court » de `globals.css` (pas au cas par cas) ; le balayage
  (`scripts/audit-balayage.js`) signale les champs courts trop larges. Pas de vide à droite, pas de
  texte d'aide qui crée des vides. Avant de présenter un écran : « est-ce que ça fait pro ? ».
- **Dates (GYL, 19 déc.)** : tout champ date est **initialisé à la date du jour** (début et fin de période
  des filtres, journaux, listes, date d'une pièce ou d'une fiche à la création). Vides voulus : date
  facultative (livraison prévue, échéance calculée, naissance, clôture prévue, fin de promotion),
  filtres de suivi long (garanties), date de verrouillage. Le balayage liste les dates restées vides.
- **Un clic = taper** (saisie avec suggestions) ; **double-clic = ouvrir le fichier** en fenêtre de
  sélection (article, client, fournisseur).
- Fiches et formulaires s'ouvrent **dans une fenêtre** au-dessus de la page (`FicheWindow`) ;
  listes et pages de réglages en pleine page.
- Clic droit sur une ligne de saisie : menu de ligne (`MenuLigne`).
- Rubriques « à venir » masquées dans les menus.
- Navigation : rubriques d'un module dans la colonne de gauche (accordéon, une section ouverte à la fois).

## 6. Règles métier

- **Réglages** : tous les réglages d'un module métier vont dans **Administration**, jamais dans le module.
  Catégories d'articles créées et modifiées seulement dans Paramètres.
- **Articles** : un article n'est **jamais créé sans code** (automatique = généré, manuel = obligatoire et
  unique). La **caisse (front office) ne crée ni ne modifie jamais d'article**, connectée ou non.
- **Stock** : seules la réception et la facture fournisseur sans réception font entrer ; le retour
  fournisseur sort ; commande et annonce jamais. Facture issue d'une réception = pas de stock.
- **Production, traiteur, fiches techniques (onglet Recette)** : visibles **uniquement pour les métiers de
  la bouche** (restauration) : menus, tuiles, droits et fiches article masqués pour le détail et les
  services ; activables dans Paramètres > Activité et modules, comme le planning et les tables.
- Négoce : se comporte comme l'achat (consultation, modification, génération).
- Front office = poste lié à **une seule caisse** ; sans caisse liée, le poste est un back office.
- Base de test : seulement dans les espaces de démonstration (`demo-*@caisse.test`), données fictives.

## 7. Captures et modèles fournis par GYL

Les captures de GYL viennent d'un logiciel existant : **reprendre l'organisation**, jamais les noms,
logos, marques ni données réelles visibles.

## 8. Technique

- Next.js 16 (App Router, server actions), PostgreSQL, Drizzle. Migrations dans `drizzle/`,
  appliquées au build (`scripts/migrate.mjs`).
- Une seule base de code ; SQL Server viendra plus tard comme second pilote, pas comme second logiciel.
- Local : `service postgresql start` **avant** `npm run build` ou `npm run dev`.
  Comptes démo : `demo-detail@`, `demo-resto@`, `demo-services@caisse.test` (mot de passe `demo1234`).
- Tests e2e Playwright (scripts `node x.js`, serveur sur localhost:3000) : dossier partagé du projet
  `caisse-web/e2e/`. Les scripts qui ouvrent un client pg doivent finir par `process.exit(0)`.
- Ne jamais lancer `git stash`.
- Styles : règles globales en fin de `src/app/globals.css` (blocs datés « GYL … »).

## 9. Décisions produit

Les décisions détaillées (métiers, stock multi-dépôts, achats/négoce, étiquettes, licences,
hors connexion, NF525…) sont dans la mémoire du projet. Les relire avant de toucher à un domaine,
et y noter toute nouvelle décision de GYL.

- **Mobilité (commande sur tablette)** : module `mobilite`. Restauration : plan de salle tactile, commande par
  table (mêmes tickets de table que la caisse), options, envoi cuisine/bar (table `mobilite_bons`, écran
  /app/mobilite/cuisine), addition = demande à la caisse, qui reste seule à encaisser. Détail et négoce :
  variante commerciaux (client, encours, catalogue, remise plafonnée par le profil) qui crée devis ou
  commande par `creerDoc` (circuit négoce). Services : jamais. Rien sur les tickets ni la chaîne NF525.
  Pas de hors connexion pour Mobilité (v1).
- **Formules à plusieurs temps** (restauration) : un groupe d'options porte un `temps` (1 à 4). Le premier envoi part avec le premier temps ; « Envoyer : plat / dessert » envoie chaque temps une seule fois. Le ticket client garde une seule ligne formule. Aucun impact sur la chaîne NF525.
- **Utilisateurs et commerciaux** : deux fichiers distincts (Utilisateurs = ceux qui se connectent ; Fichier des commerciaux = les vendeurs, table `vendeurs`). Un utilisateur peut être rattaché à un vendeur (champ « Vendeur rattaché », un seul utilisateur par vendeur) mais ce n'est pas obligatoire ; sans rattachement rien ne change. Jamais de suppression d'utilisateur : désactiver.
- Addition séparée (restauration) : une part = un ticket ordinaire dans la chaîne NF525 (jamais de logique de montant hors empreinte) ; le plan de parts vit sur le ticket de table, le serveur relit le plan avant d'accepter le ticket (partTotalCents seulement via createSale links.partie) ; la note n'est pas un ticket. FEC : généré depuis Administration (Comptabilité), en lecture seule, ne modifie jamais tickets ni chaîne.
