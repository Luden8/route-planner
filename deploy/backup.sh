#!/bin/sh
# Runs inside the "backup" service: one copy of the database a day, the old ones removed.
# `docker compose run --rm backup once` makes one more right now.
umask 077 # the copies hold addresses of customers and password hashes

dump() {
  if pg_dump -Fc -f "$1.part" && mv "$1.part" "$1"; then echo "Saved $1"
  else rm -f "$1.part"; echo "The copy failed" >&2; return 1; fi
}

if [ "$1" = once ]; then dump "/backups/routes-$(date +%F-%H%M%S).dump"; exit; fi

while true; do
  today=/backups/routes-$(date +%F).dump
  # Old copies go only when there is a new one: a broken database must not cost them all.
  if [ -f "$today" ] || dump "$today"; then
    find /backups -name 'routes-*.dump' -mtime "+${KEEP_DAYS:-14}" -delete
  fi
  sleep 3600
done
