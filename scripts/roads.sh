#!/bin/sh
# Road data for the demo area (Houston) and the local router that serves it.
# The first run downloads the map of Texas (about 700 MB) and takes several minutes.
# Map data © OpenStreetMap contributors, ODbL; extract by Geofabrik.
set -e
cd "$(dirname "$0")/.."
OSRM=ghcr.io/project-osrm/osrm-backend:v6.0.0
in_data() { docker run --rm -v "$PWD/data:/data" "$@"; }
mkdir -p data
if [ ! -f data/ready ]; then
  if [ ! -f data/houston.osm.pbf ]; then
    curl -fL -C - -o data/texas.osm.pbf https://download.geofabrik.de/north-america/us/texas-latest.osm.pbf
    in_data debian:bookworm-slim sh -c 'apt-get update -qq && apt-get install -y -qq osmium-tool >/dev/null &&
      osmium extract --overwrite -b -95.85,29.40,-94.95,30.20 /data/texas.osm.pbf -o /data/houston.osm.pbf'
    rm data/texas.osm.pbf
  fi
  in_data $OSRM osrm-extract -p /opt/car.lua /data/houston.osm.pbf
  # Contraction hierarchies: several times faster at tables of distances than the other algorithm.
  in_data $OSRM osrm-contract /data/houston.osrm
  touch data/ready
fi
docker compose --profile roads up -d roads
