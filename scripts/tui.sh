#!/usr/bin/env bash
set -e

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"
cd "$DIR"

if [ ! -f ./bin/jita ] || [ cmd/jita/main.go -nt ./bin/jita ]; then
  go build -o bin/jita cmd/jita/main.go
fi

exec ./bin/jita "$@"
