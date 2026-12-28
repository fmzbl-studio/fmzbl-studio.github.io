#!/bin/sh
# Run against a private installation so a local project is never changed.
set -eu
source_file=$(cd "$(dirname "$0")/../assets/guides" && pwd)/release-desk.cedr
sandbox=$(mktemp -d)
trap 'rm -rf "$sandbox"' EXIT
export CEDRON_SESSION_DIR="$sandbox/sessions" CEDRON_CATALOG="$sandbox/project"
mkdir -p "$CEDRON_SESSION_DIR" "$CEDRON_CATALOG"
cd "$sandbox"
plugin() { "${CEDRON:-cedron-lab}" plugin "$@"; }
send() {
    plugin run fix-review ui "$1" "${2:-}" > page
    expect '("workspace"'
}
expect() { grep -Fq "$1" page || { echo "Expected $1" >&2; cat page >&2; exit 1; }; }
absent() { if grep -Fq "$1" page; then echo "Unexpected $1" >&2; exit 1; fi; }
plugin check "$source_file"
plugin install "$source_file"
plugin set fix-review team Platform
send open
expect 'Choose a name'
send new '  '
expect 'Enter a candidate'
send new 'APP-42 rc1'
expect 'Platform / APP-42 rc1'
expect '0 of 4 checks recorded'
send a-repro '25 6 returned 4'
send a-tests '25 6 now returns 5'
send a-review 'Rae, PR 94'
send a-undo 'Sam, v0.9'
expect '("progress" 100'
expect 'Ready for decision'
send a-tests ' '
expect 'Enter evidence'
expect '25 6 now returns 5'
send a-clear-tests
expect 'Needs evidence'
expect '("progress" 75'
send a-tests 'CI 100'
send a-block 'Sam owns staging'
expect 'Blocked'
absent 'Ready for decision'
send a-block 'Sam owns staging'
expect 'Already tracked.'
for value in two three four; do send a-block "$value"; done
send a-block five
expect 'Four blockers open'
send new 'APP-42 rc2'
expect '0 of 4 checks recorded'
absent 'Sam owns staging'
send a-review stale
expect 'Refresh this panel'
send b-tests 'Second attempt'
send switch 'APP-42 rc1'
expect 'Sam owns staging'
expect 'CI 100'
absent 'Second attempt'
for slot in b1 b2 b3 b4; do send "a-clear-$slot"; done
expect 'Ready for decision'
send a-reset 'APP-42 rc2'
expect 'Enter the exact candidate name'
send a-reset 'APP-42 rc1'
absent 'CI 100'
expect 'Second attempt'
send new 'rc3'
send a-tests 'stale'
expect 'Refresh this panel'
send a1-tests 'Fresh evidence'
send open
expect 'Fresh evidence'
for candidate in rc4 rc5 rc6 rc7; do send new "$candidate"; done
send new rc8
expect 'All six reviews are in use'
send switch rc3
expect 'Fresh evidence'
for entry in 'a1 rc3' 'b APP-42 rc2' 'c rc4' 'd rc5' 'e rc6' 'f rc7'; do
    send "${entry%% *}-reset" "${entry#* }"
done
expect 'Choose a name'
echo 'Fix review checks passed'
