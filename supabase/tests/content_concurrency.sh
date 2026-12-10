#!/usr/bin/env bash
# Invoked by run.sh only, against its disposable socket-only PostgreSQL17.
set -euo pipefail
test "${PGHOST:-}" != "" && test -d "$PGHOST" || { echo "Run through supabase/tests/run.sh"; exit 1; }
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
uid=00000000-0000-0000-0000-000000000002
psql -X -v ON_ERROR_STOP=1 -q <<SQL
delete from lunarix_private.content_queue where user_id='$uid';
delete from lunarix_private.content_rates where user_id='$uid';
SQL
enqueue() {
  psql -X -v ON_ERROR_STOP=1 -Atq > "$1" <<SQL
set role service_role;
select public.content_enqueue_resolved('$uid',
'{"kind":"mod","target":{"minecraft":"1.21.11","loader":"fabric"},"selection":{"project_id":"Race0001","version_id":"Race0002","file_id":"race.jar"}}',
jsonb_build_array(jsonb_build_object('kind','mod','project_id','Race0001','version_id','Race0002','file_id','race.jar',
'url','https://cdn.modrinth.com/data/Race0001/versions/Race0002/race.jar','sha512',repeat('b',128),'size',1024)));
SQL
}
enqueue "$tmp/a" & a=$!
enqueue "$tmp/b" & b=$!
wait "$a"; wait "$b"
cmp "$tmp/a" "$tmp/b"
test "$(psql -X -Atqc "select count(*) from lunarix_private.content_queue where user_id='$uid'")" = 1
item="$(psql -X -Atqc "select id from lunarix_private.content_queue where user_id='$uid'")"
psql -X -v ON_ERROR_STOP=1 -q <<SQL
update lunarix_private.content_queue set status='failed' where id='$item';
SQL
retry() {
  psql -X -v ON_ERROR_STOP=1 -Atq > "$1" <<SQL
set role authenticated;
set request.jwt.claim.sub='$uid';
set request.jwt.claims='{"aal":"aal2"}';
select public.content_sync('retry','{"id":"$item","attempt":1}');
SQL
}
retry "$tmp/a" & a=$!
retry "$tmp/b" & b=$!
wait "$a"; wait "$b"
test "$(cat "$tmp/a" "$tmp/b" | rg -c '"ok": true')" = 1
test "$(cat "$tmp/a" "$tmp/b" | rg -c '"error": "stale_request"')" = 1
test "$(psql -X -Atqc "select attempt from lunarix_private.content_queue where id='$item'")" = 2
authorize() {
  psql -X -v ON_ERROR_STOP=1 -Atq > "$1" <<SQL
set role authenticated;
set request.jwt.claim.sub='$uid';
set request.jwt.claims='{"aal":"aal2"}';
select public.content_sync('authorize_enqueue');
SQL
}
pids=()
for n in $(seq 1 12); do authorize "$tmp/auth-$n" & pids+=("$!"); done
for pid in "${pids[@]}"; do wait "$pid"; done
test "$(cat "$tmp"/auth-* | rg -c '"enabled": true')" = 10
test "$(cat "$tmp"/auth-* | rg -c '"error": "rate_limited"')" = 2
echo 'PASS: simultaneous content dedup, single retry transition and resolver rate bound'
