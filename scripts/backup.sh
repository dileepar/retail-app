#!/usr/bin/env bash
# Saves the database and uploaded photos to ./backups and keeps the newest 14 of each.
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p backups
stamp=$(date +%Y%m%d-%H%M%S); out="backups/retail-$stamp.dump"
docker compose exec -T db pg_dump -U "${POSTGRES_USER:-retail}" -Fc retail > "$out.part"
mv "$out.part" "$out"
if [ -d storage ]; then tar czf "backups/photos-$stamp.tgz" storage; fi
ls -t backups/retail-*.dump | tail -n +15 | xargs -r rm --
ls -t backups/photos-*.tgz 2>/dev/null | tail -n +15 | xargs -r rm -- || true
echo "Saved $out"
