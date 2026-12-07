#!/bin/sh
# Everything at once: the database, whatever of the helper services has been set up, the API
# and the web interface at http://localhost:5173. Ctrl+C stops the two servers.
set -e
cd "$(dirname "$0")/.."
docker compose up -d --wait db
if [ -f data/ready ]; then docker compose --profile roads up -d roads
else echo "No road data (distances are estimated): ./scripts/roads.sh"; fi
if [ -f data/tiger-houston.tar.gz ]; then docker compose --profile geocoder up -d geocoder
else echo "No address search: ./scripts/geocoder.sh"; fi
docker compose --profile solver up -d solver
(cd web && pnpm install --silent)
echo "Log in as admin; the password is in $PWD/data/admin-password.txt (written at the first start)."
trap 'trap - INT TERM EXIT; kill 0' INT TERM EXIT
(cd server && go run ./cmd/api) &
(cd web && pnpm dev) &
wait
