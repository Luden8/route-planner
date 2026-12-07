#!/bin/sh
# Address search for the demo area (Houston): a local Nominatim, so that addresses stay here.
# House numbers come from the US Census (TIGER), because the map itself has few of them.
# The first run downloads about 2 GB and takes a while; later runs only start the server.
set -e
cd "$(dirname "$0")/.."
./scripts/map.sh
if [ ! -f data/tiger-houston.tar.gz ]; then
  # The file covers the whole country: only the counties around Houston are kept, as it streams by.
  rm -rf data/tiger && mkdir -p data/tiger
  curl -fL -A route-planner-setup https://nominatim.org/data/tiger-nominatim-preprocessed-latest.csv.tar.gz |
    docker run --rm -i -v "$PWD/data/tiger:/out" debian:bookworm-slim tar -xzf - -C /out --wildcards \
      '*48201.csv' '*48157.csv' '*48339.csv' '*48167.csv' '*48039.csv' '*48473.csv' '*48071.csv' '*48291.csv'
  # Without the "._" files macOS would add: the importer reads every file in the archive.
  COPYFILE_DISABLE=1 tar --no-xattrs -czf data/tiger-houston.part.tar.gz -C data/tiger .
  mv data/tiger-houston.part.tar.gz data/tiger-houston.tar.gz
  rm -rf data/tiger
fi
docker compose --profile geocoder up -d geocoder
echo "The address search is starting. The first time it builds its database; follow it with:"
echo "  docker compose --profile geocoder logs -f geocoder"
