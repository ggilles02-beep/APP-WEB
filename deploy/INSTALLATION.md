# Installer l'application sur un serveur dédié

Le dossier contient tout ce qu'il faut pour faire tourner l'application sur votre propre serveur :

| Service | Rôle |
|---|---|
| `app` | l'application (gestion, caisse, statistiques…) |
| `base` | la base de données PostgreSQL 17 |
| `https` | le HTTPS automatique (certificat Let's Encrypt obtenu et renouvelé tout seul) |
| `sauvegarde` | une sauvegarde complète de la base chaque nuit, gardée 14 jours |

## 1. Ce qu'il faut

- Un serveur Linux (Debian, Ubuntu…) avec 2 Go de mémoire et 20 Go de disque au minimum.
- Docker et Docker Compose : https://docs.docker.com/engine/install/
- Un nom de domaine (ex. `caisse.mon-entreprise.fr`) qui pointe vers l'adresse IP du serveur.
- Les ports 80 et 443 ouverts vers le serveur.

## 2. Installer

```sh
git clone https://github.com/ggilles02-beep/APP-WEB.git caisse
cd caisse
cp deploy/env.exemple .env
```

Ouvrez `.env` et remplissez :

- `DOMAINE` : votre nom de domaine ;
- `POSTGRES_PASSWORD` : un mot de passe long (par exemple le résultat de `openssl rand -hex 24`) ;
- `SESSION_SECRET` : une clé de 64 caractères (`openssl rand -hex 32`).

Puis lancez :

```sh
docker compose up -d --build
```

Au premier démarrage, les tables de la base sont créées automatiquement. Ouvrez `https://votre-domaine` et créez votre espace : le premier compte est le gérant.

## 3. Mettre à jour

```sh
cd caisse
git pull
docker compose up -d --build
```

La base est mise à jour automatiquement au redémarrage (les données sont conservées). Faites une sauvegarde manuelle avant une grosse mise à jour (voir ci-dessous).

## 4. Sauvegardes

- Une sauvegarde est faite chaque nuit à `HEURE_SAUVEGARDE` heures dans `deploy/sauvegardes/` (fichiers `caisse-AAAA-MM-JJ.dump`), et gardée `CONSERVER_JOURS` jours.
- **Copiez ce dossier ailleurs** (autre disque, stockage en ligne) : une sauvegarde sur le même serveur ne protège pas d'une panne de disque.
- Sauvegarde immédiate :

```sh
docker compose exec base pg_dump -U caisse -d caisse -Fc > sauvegarde-$(date +%F).dump
```

- Restauration (remplace les données actuelles) :

```sh
docker compose stop app
docker compose exec -T base pg_restore -U caisse -d caisse --clean --if-exists < deploy/sauvegardes/caisse-AAAA-MM-JJ.dump
docker compose start app
```

## 5. Commandes utiles

| Besoin | Commande |
|---|---|
| Voir l'état | `docker compose ps` |
| Voir les journaux de l'application | `docker compose logs -f app` |
| Redémarrer | `docker compose restart app` |
| Tout arrêter | `docker compose down` (les données restent) |

## 6. Sans nom de domaine (réseau local uniquement)

Dans `deploy/Caddyfile`, remplacez `{$DOMAINE}` par `:80` et mettez `DOMAINE=local` dans `.env`. L'application est alors accessible en `http://adresse-du-serveur` depuis le réseau du magasin (sans HTTPS : à réserver à un réseau fermé).

## 7. Version en ligne

La même application tourne aussi en ligne (hébergement Vercel et base Neon) : rien dans le code ne dépend de l'un ou de l'autre. Seule l'adresse de la base (`DATABASE_URL`) et la clé `SESSION_SECRET` changent.
