#!/bin/sh
# Sauvegarde quotidienne de la base, à l'heure HEURE_SAUVEGARDE, conservée CONSERVER_JOURS jours.
set -eu
mkdir -p /sauvegardes
while true; do
  if [ "$(date +%H)" = "${HEURE_SAUVEGARDE}" ] && [ ! -f "/sauvegardes/caisse-$(date +%F).dump" ]; then
    pg_dump -h "${PGHOST:-base}" -U caisse -d caisse -Fc -f "/sauvegardes/caisse-$(date +%F).dump.tmp" \
      && mv "/sauvegardes/caisse-$(date +%F).dump.tmp" "/sauvegardes/caisse-$(date +%F).dump" \
      && echo "Sauvegarde du $(date +%F) faite."
    find /sauvegardes -name 'caisse-*.dump' -mtime +"${CONSERVER_JOURS}" -exec rm -f {} \;
  fi
  sleep 600
done
