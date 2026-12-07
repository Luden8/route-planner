#!/bin/sh
# Road data for the demo area (Houston) and the local router that serves it.
# The first run downloads the map (see map.sh) and takes several minutes.
set -e
cd "$(dirname "$0")/.."
OSRM=ghcr.io/project-osrm/osrm-backend:v6.0.0
in_data() { docker run --rm -v "$PWD/data:/data" "$@"; }
./scripts/map.sh
if [ ! -f data/ready ]; then
  in_data $OSRM osrm-extract -p /opt/car.lua /data/houston.osm.pbf
  # Contraction hierarchies: several times faster at tables of distances than the other algorithm.
  in_data $OSRM osrm-contract /data/houston.osrm
  touch data/ready
fi
docker compose --profile roads up -d roads
