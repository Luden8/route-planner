#!/bin/sh
# The API for end-to-end tests: a fresh database for every run, next to the demo one.
set -e
cd "$(dirname "$0")/../.."
docker compose up -d --wait db
docker compose exec -T db psql -U routes -d postgres -q \
  -c 'DROP DATABASE IF EXISTS routes_e2e WITH (FORCE)' -c 'CREATE DATABASE routes_e2e'
# The built page too, at the API's own address: only there does it keep itself for offline.
(cd web && pnpm build >/dev/null)
cd server
export WEB_DIR=../web/dist
DATABASE_URL='postgres://routes:routes@127.0.0.1:54329/routes_e2e?sslmode=disable' exec go run ./cmd/api
