#!/usr/bin/env bash
# Construit le patch de mise à jour de Rivtek Gestion, démonstration (Mise-a-jour-RivtekGestion-demo.exe) depuis Linux.
#   deploy/windows/construire-patch.sh [dossier_de_sortie] ["libellé de la version"]
# Le patch ne contient que l'application (dossier app + lanceur) : Node.js et PostgreSQL du poste sont gardés.
# Avec CIBLE=linux : prépare seulement le dossier du patch (essai de mise-a-jour.mjs sous Linux), sans .exe.
set -euo pipefail

DEPOT="$(cd "$(dirname "$0")/../.." && pwd)"
SORTIE="${1:-$DEPOT/dist-windows}"
CIBLE="${CIBLE:-win}"
COMMIT="$(git -C "$DEPOT" rev-parse --short HEAD 2>/dev/null || echo inconnu)"
LIBELLE="${2:-mise à jour du $(date +%d/%m/%Y) ($COMMIT)}"
mkdir -p "$SORTIE"

echo "== 1. Application seule (construire.sh avec APP_SEULE=1)"
APP_SEULE=1 CIBLE="$CIBLE" bash "$DEPOT/deploy/windows/construire.sh" "$SORTIE"
STAGE="$SORTIE/stage-app"
cp "$DEPOT/deploy/windows/patch/mise-a-jour.mjs" "$STAGE/mise-a-jour.mjs"
node -e 'require("fs").writeFileSync(process.argv[1], JSON.stringify({ libelle: process.argv[2], commit: process.argv[3], date: new Date().toISOString() }, null, 2))' "$STAGE/version.json" "$LIBELLE" "$COMMIT"

if [ "$CIBLE" != win ]; then
  rm -rf "$SORTIE/patch-linux"; mv "$STAGE" "$SORTIE/patch-linux"
  echo "Dossier du patch (Linux) : $SORTIE/patch-linux"; exit 0
fi

echo "== 2. Patch NSIS"
VERSION="$(sed -n 's/^export const VERSION = "\(.*\)";/\1/p' "$DEPOT/src/lib/version.ts")"
LC_ALL=C.UTF-8 makensis -V2 -DVERSION="${VERSION:-0.1.0}" -DLIBELLE="$LIBELLE" -DSTAGE="$STAGE" -DSORTIE="$SORTIE/Mise-a-jour-RivtekGestion-demo.exe" "$DEPOT/deploy/windows/patch/patch.nsi"
rm -rf "$STAGE"
cp "$DEPOT/deploy/windows/patch/Mode-emploi-mise-a-jour.txt" "$SORTIE/"
ls -la "$SORTIE/Mise-a-jour-RivtekGestion-demo.exe"
