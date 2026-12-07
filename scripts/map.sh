#!/bin/sh
# The map of the demo area (Houston), shared by the road server and the address search.
# Downloads the map of Texas (about 700 MB) once and cuts the area out of it.
# Map data © OpenStreetMap contributors, ODbL; extract by Geofabrik.
set -e
cd "$(dirname "$0")/.."
mkdir -p data
if [ -f data/houston.osm.pbf ]; then exit 0; fi
curl -fL -C - -o data/texas.osm.pbf https://download.geofabrik.de/north-america/us/texas-latest.osm.pbf
docker run --rm -v "$PWD/data:/data" debian:bookworm-slim sh -c 'apt-get update -qq && apt-get install -y -qq osmium-tool >/dev/null &&
  osmium extract --overwrite -b -95.85,29.40,-94.95,30.20 /data/texas.osm.pbf -o /data/houston.part.osm.pbf'
mv data/houston.part.osm.pbf data/houston.osm.pbf
rm data/texas.osm.pbf
