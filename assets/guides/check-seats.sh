#!/usr/bin/env bash
set -eu
program=${1:-tables.fres}
check() {
  actual=$(fres --safe "$program" "$1" "$2")
  if [ "$actual" != "$3" ]; then
    printf 'FAIL %s guests, %s seats: expected %s, got %s\n' "$1" "$2" "$3" "$actual" >&2
    exit 1
  fi
  printf 'PASS %s guests, %s seats: %s tables\n' "$1" "$2" "$actual"
}
check 0 6 0
check 24 6 4
check 25 6 5
check 26 6 5
check 12 3 4
