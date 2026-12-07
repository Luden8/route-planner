#!/bin/sh
# The API for end-to-end tests: a fresh database for every run, next to the demo one.
set -e
cd "$(dirname "$0")/../.."
docker compose up -d --wait db
docker compose exec -T db psql -U routes -d postgres -q \
  -c 'DROP DATABASE IF EXISTS routes_e2e WITH (FORCE)' -c 'CREATE DATABASE routes_e2e'
cd server
DATABASE_URL='postgres://routes:routes@127.0.0.1:54329/routes_e2e?sslmode=disable' exec go run ./cmd/api
