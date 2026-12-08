#!/bin/sh
# On the server: puts the database back from a copy. What was made since the copy is lost,
# so the present state is saved first.
#
#   ./scripts/restore.sh backups/routes-2026-12-08.dump
set -e
[ -f "$1" ] || { echo "Which copy? $0 backups/routes-<date>.dump"; exit 1; }
file=$(cd "$(dirname "$1")" && pwd)/$(basename "$1")
cd "$(dirname "$0")/.."
export COMPOSE_FILE=compose.prod.yaml
# A damaged file must be found out before anything is removed.
docker compose exec -T db pg_restore --list < "$file" >/dev/null

printf 'Replace the database with %s? Type yes: ' "$1"
read -r answer
[ "$answer" = yes ] || { echo "Nothing was changed"; exit 1; }

docker compose run --rm --no-deps backup once
docker compose stop app
docker compose exec -T db dropdb -U routes --force routes
docker compose exec -T db createdb -U routes routes
docker compose exec -T db pg_restore -U routes -d routes --exit-on-error < "$file"
docker compose up -d --wait app
echo "Done"
