#!/usr/bin/env bash
set -eu
program=${1:-invoice-batch.fres}
check() {
  actual=$(fres --safe "$program" $2)
  if [ "$actual" != "$3" ]; then
    printf 'FAIL [%s]: expected [%s], got [%s]\n' "$2" "$3" "$actual" >&2
    exit 1
  fi
  printf 'PASS [%s]: %s\n' "$2" "$actual"
}
check "valid batch" "1250 300 75" "1625"
check "zero batch" "0" "0"
check "invalid line" "1250 300 pending" "Enter one or more nonnegative amounts in cents"
