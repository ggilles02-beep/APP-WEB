# Rivtek Gestion — logiciel de caisse et de gestion en ligne, configurable par métier

Application web (ordinateur ou tablette) destinée à être proposée à des commerçants.
Chaque commerçant a son **espace séparé** et choisit son **métier** à l'inscription :

| Métier | Modules activés par défaut | Types d'articles | Champs spécifiques |
|---|---|---|---|
| 🛍️ Commerce de détail | Stock, clients | Produit, produit au poids | Marque, taille, couleur, code-barres |
| 🍽️ Restauration | Tables / service, notes sur les plats | Produit, menu / formule | Allergènes, composition, poste (cuisine/bar) |
| ✂️ Services | Clients, prestataire | Prestation, produit | Durée ; fiche client enrichie |

Tout reste modifiable dans **Paramètres** : modules, types d'articles, moyens de paiement, taux de TVA,
en-tête/pied de ticket, et **champs personnalisés** (articles et clients) sans toucher au code.
Les profils métiers sont décrits dans `src/lib/metiers.ts` : ajouter un métier = ajouter une entrée.

## Fonctionnalités (v1)

- Inscription avec choix du métier et catalogue d'exemple ; connexion ; rôles gérant / vendeur
- Caisse tactile : catégories, recherche / scan code-barres, quantités, produits au poids, remises (ligne et ticket),
  notes « sans oignons », n° de table, client, prestataire, paiement multiple avec rendu monnaie
- Ticket 80 mm imprimable (imprimante thermique via le navigateur)
- Ventes : numérotation continue, empreinte chaînée (SHA-256) — une vente validée n'est jamais modifiée
- Clôture de caisse (Z) avec totaux par moyen de paiement et par taux de TVA
- Tableau de bord, articles & catégories, clients avec historique, équipe

> ⚠️ Avant toute commercialisation en France, le logiciel devra obtenir une certification **NF525**
> (loi anti-fraude TVA). La v1 en pose les bases (inaltérabilité, numérotation, clôtures) mais n'est pas certifiée.

## Technique

Next.js 16 (App Router, server actions) · PostgreSQL · Drizzle ORM · sessions JWT (cookie httpOnly).

## Lancer en local

```bash
cp .env.example .env        # puis renseigner DATABASE_URL et SESSION_SECRET
npm install
npm run db:migrate          # crée les tables
npm run db:demo             # (optionnel) 3 commerces de démo, mot de passe demo1234
npm run dev                 # http://localhost:3000
```

Variables nécessaires : `DATABASE_URL` (ajoutée automatiquement par Neon sur Vercel) et `SESSION_SECRET`.

Comptes de démo : `demo-detail@caisse.test`, `demo-resto@caisse.test`, `demo-services@caisse.test` (mot de passe `demo1234`).

## Mettre en ligne (Vercel + Neon, gratuit)

1. Sur [vercel.com](https://vercel.com), se connecter avec GitHub, **Add New → Project** et importer `app-web`.
2. Dans le projet Vercel, onglet **Storage → Neon (Postgres)** : créer une base et la relier au projet (Vercel ajoute `DATABASE_URL` tout seul).
3. Dans **Settings → Environment Variables**, ajouter `SESSION_SECRET` (longue chaîne aléatoire, 32 caractères minimum).
4. Redéployer : les tables sont créées automatiquement à chaque build (`scripts/migrate.mjs`, si `DATABASE_URL` est présent).
