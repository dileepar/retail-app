#!/usr/bin/env bash
# Restores a backup into a separate database, so the live one is never overwritten.
# Usage: bun run db:restore backups/retail-<date>.dump [database name]
set -euo pipefail
cd "$(dirname "$0")/.."
file=${1:?Give the backup file}; db=${2:-retail_restore}; user=${POSTGRES_USER:-retail}
[[ $db =~ ^[a-z_][a-z0-9_]*$ && $db != retail ]] || { echo "Choose a database name other than retail"; exit 1; }
[ -f "$file" ] || { echo "No such file: $file"; exit 1; }
docker compose exec -T db createdb -U "$user" "$db"
docker compose exec -T db pg_restore -U "$user" -d "$db" --exit-on-error < "$file"
echo "Restored into $db. Point DATABASE_URL at it, start the worker first so it reconciles pending payments and refunds with the provider, then start the shop."
