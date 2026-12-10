#!/usr/bin/env bash
# Called ONLY by run.sh with its private socket-only cluster.
set -euo pipefail
test "${PGHOST:-}" != "" && test -d "$PGHOST" || { echo "Run through supabase/tests/run.sh"; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
send() {
  local uid="$1" target="$2" out="$3"
  psql -X -v ON_ERROR_STOP=1 -At > "$out" <<SQL
set role authenticated;
set request.jwt.claim.sub = '$uid';
set request.jwt.claims = '{"sub":"$uid","aal":"aal2","session_id":"10000000-0000-0000-0000-000000000099"}';
select public.site_social('send', '$target');
SQL
}
send 10000000-0000-0000-0000-000000000001 Stranger "$tmp/a" &
a=$!
send 10000000-0000-0000-0000-000000000003 Orbit "$tmp/b" &
b=$!
wait "$a"; wait "$b"
cat "$tmp/a" "$tmp/b"
test "$(rg -c '"ok": true' "$tmp/a" "$tmp/b" --no-filename | awk '{s+=$1} END {print s}')" = 1
test "$(rg -c '"error": "already_exists"' "$tmp/a" "$tmp/b" --no-filename | awk '{s+=$1} END {print s}')" = 1
echo 'PASS: simultaneous reverse-pair sends create exactly one pending row'
