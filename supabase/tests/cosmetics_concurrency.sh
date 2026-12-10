#!/usr/bin/env bash
# Inherited local socket-only PG from run.sh, never accepts a database URL.
set -euo pipefail
scratch="$(mktemp -d)"
trap 'rm -rf "$scratch"' EXIT
# Both concurrent writers expect revision 0: precisely one can win.
for n in 1 2; do
  psql -X -v ON_ERROR_STOP=1 -At > "$scratch/$n" <<'SQL' &
set role authenticated;
set request.jwt.claim.sub='c0000000-0000-0000-0000-000000000002';
select public.site_cosmetics('equip',auth.uid(),'WINGS','fixture-wings',0);
SQL
done
wait
test "$(cat "$scratch/1" "$scratch/2" | rg -c '"revision": 1')" = 1
test "$(cat "$scratch/1" "$scratch/2" | rg -c 'stale_revision')" = 1
echo 'PASS: concurrent cosmetics CAS allows exactly one writer'
