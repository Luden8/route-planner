#!/bin/sh
# Sets the application up on a server, and brings it up to date after new code is copied there.
#
#   ./scripts/server.sh routes.example.com    the first time
#   ./scripts/server.sh                       later
#
# docs/SERVER.md tells what the server needs.
set -e
cd "$(dirname "$0")/.."
# The .env written here would send every `docker compose` of a developer's copy to the server setup.
[ "$(uname)" = Linux ] || [ "$ANYWHERE" = 1 ] || { echo "This is for the server; here use ./scripts/dev.sh"; exit 1; }
for tool in docker curl openssl; do
  command -v $tool >/dev/null || { echo "Install $tool first"; exit 1; }
done
docker compose version >/dev/null

export COMPOSE_FILE=compose.prod.yaml
if [ ! -f .env ]; then
  [ -n "$1" ] || { echo "The first time give the domain: $0 routes.example.com"; exit 1; }
  (umask 077 && cat > .env <<ENV
COMPOSE_FILE=compose.prod.yaml
DOMAIN=$1
POSTGRES_PASSWORD=$(openssl rand -hex 24)
# The time zone of the drivers: it decides which day is today.
APP_TZ=America/Chicago
ENV
  )
elif [ -n "$1" ]; then
  (umask 077 && { grep -v '^DOMAIN=' .env; echo "DOMAIN=$1"; } > .env.new)
  mv .env.new .env
fi

./scripts/roads.sh
./scripts/geocoder.sh
# A copy of what there is, before new code touches it.
if [ -n "$(docker compose ps -q db)" ]; then docker compose run --rm --no-deps backup once; fi
docker compose up -d --build --wait
# These two read files of deploy/, whose new contents Compose does not notice by itself.
docker compose up -d --no-deps --force-recreate --wait web backup

domain=$(sed -n 's/^DOMAIN=//p' .env)
url="https://$domain${HTTPS_PORT:+:$HTTPS_PORT}"
echo
if curl -fsS -o /dev/null -m 10 --retry 6 --retry-delay 5 --retry-all-errors "$url" 2>/dev/null; then
  echo "Running at $url"
else
  echo "Started, but $url does not answer with a valid certificate yet."
  echo "Check that the name points here and ports 80 and 443 are open: docker compose logs web"
fi
echo "The first account is admin; its password: docker compose exec app cat /state/admin-password.txt"
