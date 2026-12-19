#!/usr/bin/env bash
# Construit l'installateur Windows de démonstration de Rivtek Gestion (RivtekGestion-Beta-<version>-Setup.exe) depuis Linux.
#   deploy/windows/construire.sh [dossier_de_sortie]
# Avec APP_SEULE=1, prépare seulement l'application (pour le patch, voir construire-patch.sh).
# Il faut : node 22+, npm, curl, python3, unzip, makensis (paquet « nsis »).
# Avec CIBLE=linux, prépare seulement le même dossier pour Linux (essai du lanceur), sans installateur.
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
SORTIE="${1:-$DEPOT/dist-windows}"
CIBLE="${CIBLE:-win}"
NODE_VERSION="${NODE_VERSION:-22.24.0}"
PG_VERSION="${PG_VERSION:-17.12.0-beta.19}"     # paquets npm @embedded-postgres (PostgreSQL 17)
VC_VERSION="${VC_VERSION:-14.51.36231}"        # paquet PyPI msvc-runtime (vcruntime140.dll, msvcp140.dll)
ELECTRON_VERSION="${ELECTRON_VERSION:-45.8.2}" # coque de l'application de bureau (fenêtre, icône, menu)
ELECTRON_CACHE="${ELECTRON_CACHE:-$HOME/.cache/rivtek-electron}"
TRAVAIL="$(mktemp -d)"
trap 'rm -rf "$TRAVAIL"' EXIT
STAGE="$TRAVAIL/stage"
mkdir -p "$SORTIE" "$STAGE" "$TRAVAIL/dl"

echo "== 0. Icône : deploy/windows/caisse.ico (logo Rivtek Gestion, R blanc en police feutre dans un carré marine, kit communication/logo/final)"
# ICONE_DEPUIS_SVG=1 : refaire caisse.ico depuis deploy/windows/icone.svg (ancienne icône, plus utilisée par défaut).
if [ "${ICONE_DEPUIS_SVG:-0}" = 1 ] && NODE_PATH="$(npm root -g)" node -e "require('playwright')" 2>/dev/null; then
  NODE_PATH="$(npm root -g)" node "$DEPOT/deploy/windows/icone.cjs"
fi

echo "== 1. Construction de l'application (Next.js autonome)"
cp -r "$DEPOT" "$TRAVAIL/src"
rm -rf "$TRAVAIL/src/.git" "$TRAVAIL/src/node_modules" "$TRAVAIL/src/.next" "$TRAVAIL/src/dist-windows"
cd "$TRAVAIL/src"
# Mode autonome ajouté à la config du dépôt (on garde ses en-têtes de sécurité).
grep -q 'const nextConfig: NextConfig = {' next.config.ts
sed -i 's/const nextConfig: NextConfig = {/const nextConfig: NextConfig = { output: "standalone",/' next.config.ts
npm ci --no-audit --no-fund
# Poste Windows : heure du PC (src/lib/fuseau.ts), écrite dans le code serveur et navigateur à la construction.
NEXT_PUBLIC_FUSEAU=local NEXT_TELEMETRY_DISABLED=1 npx next build
cp -r .next/standalone "$STAGE/app"
cp -r .next/static "$STAGE/app/.next/static"
[ -d public ] && cp -r public "$STAGE/app/public"
cp -r drizzle "$STAGE/app/drizzle"
echo "" > "$TRAVAIL/vide.js"
ESB="npx esbuild --bundle --platform=node --format=esm --target=node22 --external:pg --external:next"
REQ="--banner:js=import{createRequire}from'module';const require=createRequire(import.meta.url);"
$ESB scripts/migrate.mjs "$REQ" --outfile="$STAGE/app/migrate.mjs"
$ESB scripts/demo.ts "$REQ" --define:process.env.NEXT_PUBLIC_FUSEAU='"local"'  --alias:server-only="$TRAVAIL/vide.js" --outfile="$STAGE/app/demo.mjs"
$ESB deploy/windows/creer-base.mjs --outfile="$STAGE/app/creer-base.mjs"
# Certificat du serveur (liaison chiffrée avec les caisses) : node-forge intégré au fichier, pas ajouté à l'appli web.
npm i --no-save --no-audit --no-fund node-forge@1 >/dev/null
$ESB deploy/windows/certificat.mjs "$REQ" --outfile="$STAGE/app/certificat.mjs"
cp deploy/windows/lanceur.mjs "$STAGE/lanceur.mjs"
cp deploy/windows/LISEZMOI.txt "$STAGE/LISEZMOI.txt"
cp deploy/windows/caisse.ico "$STAGE/caisse.ico"

# Module d'images (sharp) : binaire de la plateforme visée seulement.
rm -rf "$STAGE/app/node_modules/@img"/sharp-*
if [ "$CIBLE" = win ]; then
  SHARP_V="$(node -p "require('$STAGE/app/node_modules/sharp/package.json').version")"
  (cd "$TRAVAIL/dl" && npm pack "@img/sharp-win32-x64@$SHARP_V" >/dev/null && mkdir -p "$STAGE/app/node_modules/@img/sharp-win32-x64" && tar xzf img-sharp-win32-x64-*.tgz -C "$STAGE/app/node_modules/@img/sharp-win32-x64" --strip-components=1)
else
  cp -r node_modules/@img/sharp-linux-x64 node_modules/@img/sharp-libvips-linux-x64 "$STAGE/app/node_modules/@img/" 2>/dev/null || true
fi

echo "== 1b. Application de bureau (Electron $ELECTRON_VERSION) : dossier « bureau »"
# Même application que l'installation web : la coque ne fait qu'ouvrir sa fenêtre sur le serveur (local ou réseau).
EPLAT="$([ "$CIBLE" = win ] && echo win32-x64 || echo linux-x64)"
EZIP="electron-v$ELECTRON_VERSION-$EPLAT.zip"
mkdir -p "$ELECTRON_CACHE"
if [ ! -f "$ELECTRON_CACHE/$EZIP" ]; then
  curl -fsSL "https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/$EZIP" -o "$ELECTRON_CACHE/$EZIP.tmp"
  curl -fsSL "https://github.com/electron/electron/releases/download/v$ELECTRON_VERSION/SHASUMS256.txt" | grep " \*\?$EZIP\$" | sed "s#$EZIP#$ELECTRON_CACHE/$EZIP.tmp#" | sha256sum -c -
  mv "$ELECTRON_CACHE/$EZIP.tmp" "$ELECTRON_CACHE/$EZIP"
fi
mkdir -p "$STAGE/bureau"
unzip -q "$ELECTRON_CACHE/$EZIP" -d "$STAGE/bureau"
# Langues de l'interface Chromium : français et anglais seulement ; pas l'appli d'exemple d'Electron.
find "$STAGE/bureau/locales" -name '*.pak' ! -name 'fr.pak' ! -name 'en-US.pak' -delete
rm -f "$STAGE/bureau/resources/default_app.asar" "$STAGE/bureau/LICENSES.chromium.html"
mkdir -p "$STAGE/bureau/resources/app"
cp "$DEPOT/deploy/windows/bureau/main.cjs" "$DEPOT/deploy/windows/bureau/icone.png" "$STAGE/bureau/resources/app/"
VERSION_APP="$(sed -n 's/^export const VERSION = "\(.*\)";/\1/p' "$DEPOT/src/lib/version.ts")"
node -e 'const f=process.argv[1],p=require(f);p.version=process.argv[2]||p.version;require("fs").writeFileSync(process.argv[3],JSON.stringify(p,null,2))' "$DEPOT/deploy/windows/bureau/package.json" "${VERSION_APP:-0.1.0}" "$STAGE/bureau/resources/app/package.json"
if [ "$CIBLE" = win ]; then
  mv "$STAGE/bureau/electron.exe" "$STAGE/bureau/Rivtek Gestion.exe"
  (cd "$TRAVAIL/dl" && npm init -y >/dev/null && npm i --no-audit --no-fund resedit@3 >/dev/null)
  NODE_PATH="$TRAVAIL/dl/node_modules" node "$DEPOT/deploy/windows/bureau/habiller-exe.cjs" "$STAGE/bureau/Rivtek Gestion.exe" "$DEPOT/deploy/windows/caisse.ico" "${VERSION_APP:-0.1.0}"
else
  mv "$STAGE/bureau/electron" "$STAGE/bureau/rivtek-gestion"
fi

# APP_SEULE=1 : on s'arrête ici, les dossiers « app » et « bureau » (et le lanceur) suffisent pour un patch de mise à jour.
if [ "${APP_SEULE:-0}" = 1 ]; then
  rm -rf "$SORTIE/stage-app"; mv "$STAGE" "$SORTIE/stage-app"
  echo "Dossier pour le patch : $SORTIE/stage-app"; exit 0
fi

# Version écrite par le setup aussi : sinon une réinstallation gardait le libellé de l'ancienne version.
printf '%s' "version du $(date +%d/%m/%Y) ($(git -C "$DEPOT" rev-parse --short HEAD 2>/dev/null || echo inconnu))" > "$STAGE/version-installee.txt"

echo "== 2. Node.js $NODE_VERSION et PostgreSQL ($PG_VERSION) pour $CIBLE"
cd "$TRAVAIL/dl"
mkdir -p "$STAGE/node" "$STAGE/pgsql"
if [ "$CIBLE" = win ]; then
  curl -fsSLO "https://nodejs.org/dist/v$NODE_VERSION/node-v$NODE_VERSION-win-x64.zip"
  curl -fsSL "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" | grep " node-v$NODE_VERSION-win-x64.zip\$" | sha256sum -c -
  unzip -q -j "node-v$NODE_VERSION-win-x64.zip" "node-v$NODE_VERSION-win-x64/node.exe" "node-v$NODE_VERSION-win-x64/LICENSE" -d "$STAGE/node"
  npm pack "@embedded-postgres/windows-x64@$PG_VERSION" >/dev/null
  mkdir pg && tar xzf embedded-postgres-windows-x64-*.tgz -C pg
  cp -r pg/package/native/bin pg/package/native/lib pg/package/native/share "$STAGE/pgsql/"
  # Outils graphiques et documentation inutiles ici.
  rm -f "$STAGE/pgsql/bin"/wx*.dll; rm -rf "$STAGE/pgsql/share/doc"
  # Runtime Visual C++ (requis par postgres.exe), copié à côté des programmes.
  python3 -m pip download --no-deps --only-binary=:all: --platform win_amd64 --python-version 3.12 "msvc-runtime==$VC_VERSION" -d vc >/dev/null
  python3 -I -m zipfile -e vc/*.whl vc/x
  for f in vcruntime140.dll vcruntime140_1.dll msvcp140.dll; do cp "$(find vc/x -path '*Scripts*' -iname "$f" | head -1)" "$STAGE/pgsql/bin/"; done
else
  cp "$(command -v node)" "$STAGE/node/node"
  npm pack "@embedded-postgres/linux-x64@$PG_VERSION" >/dev/null
  mkdir pg && tar xzf embedded-postgres-linux-x64-*.tgz -C pg
  cp -r pg/package/native/bin pg/package/native/lib pg/package/native/share "$STAGE/pgsql/"
  (cd "$STAGE/pgsql" && node -e '
    const fs=require("fs"),l=JSON.parse(fs.readFileSync(process.argv[1]));
    for (const {source,target} of l) { try { fs.symlinkSync(source.split("/").pop(), target.replace(/^.*?native\//,"")); } catch {} }' "$TRAVAIL/dl/pg/package/native/pg-symlinks.json")
fi

if [ "$CIBLE" != win ]; then
  rm -rf "$SORTIE/caisse-linux"; mv "$STAGE" "$SORTIE/caisse-linux"
  echo "Dossier d'essai Linux : $SORTIE/caisse-linux"; exit 0
fi

echo "== 3. Installateur NSIS"
# Numéro de version : src/lib/version.ts (affiché « Version bêta x.y.z » dans l'appli).
VERSION="$(sed -n 's/^export const VERSION = "\(.*\)";/\1/p' "$DEPOT/src/lib/version.ts")"
VERSION="${VERSION:-$(node -p "require('$DEPOT/package.json').version")}"
LC_ALL=C.UTF-8 makensis -V2 -DVERSION="$VERSION" -DSTAGE="$STAGE" -DSORTIE="$SORTIE/RivtekGestion-Beta-$VERSION-Setup.exe" "$DEPOT/deploy/windows/installeur.nsi"
ls -la "$SORTIE/RivtekGestion-Beta-$VERSION-Setup.exe"
