#!/bin/sh
# Plays the drivers of today's dispatched routes; see server/cmd/drive for the options.
cd "$(dirname "$0")/../server" && exec go run ./cmd/drive "$@"
