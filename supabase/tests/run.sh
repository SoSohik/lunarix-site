#!/usr/bin/env bash
# Creates its own socket-only Postgres 17 instance. No production URL accepted.
set -euo pipefail
cd "$(dirname "$0")/../.."
export LC_ALL=C
PG_BIN="${PG_BIN:-$(pg_config --bindir)}"
if ! "$PG_BIN/postgres" --version | rg -q 'PostgreSQL\) 17\.'; then
  echo 'ERROR: install PostgreSQL 17 and set PG_BIN to its bin directory.' >&2
  exit 1
fi
cmp supabase/migrations/20261208220000_subscriptions.sql supabase/apply_live.sql
cmp supabase/migrations/20261209120000_profiles.sql supabase/apply_live_profiles.sql
cmp supabase/migrations/20261209130000_auth_2fa.sql supabase/apply_live_auth_2fa.sql
cmp supabase/migrations/20261210120000_site_social.sql supabase/apply_live_social.sql
scratch="$(mktemp -d)"
as_pg=()
if [ "$(id -u)" = 0 ]; then
  chown postgres:postgres "$scratch"
  as_pg=(runuser -u postgres --)
fi
cleanup() {
  "${as_pg[@]}" "$PG_BIN/pg_ctl" -D "$scratch/data" -m immediate stop >/dev/null 2>&1 || true
  rm -rf "$scratch"
}
trap cleanup EXIT
"${as_pg[@]}" "$PG_BIN/initdb" -D "$scratch/data" --username=postgres --no-locale -E UTF8 --auth=trust >/dev/null
mkdir "$scratch/socket"
if [ "$(id -u)" = 0 ]; then chown postgres:postgres "$scratch/socket"; fi
"${as_pg[@]}" "$PG_BIN/pg_ctl" -D "$scratch/data" \
  -l "$scratch/postgres.log" -o "-F -k $scratch/socket -c listen_addresses=''" -w start >/dev/null
export PGHOST="$scratch/socket" PGPORT=5432 PGUSER=postgres PGDATABASE=postgres
unset PGHOSTADDR PGSERVICE PGSERVICEFILE PGOPTIONS
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/auth_shim.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261208220000_subscriptions.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/subscriptions.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/profiles_seed.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261209120000_profiles.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/profiles.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261209130000_auth_2fa.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/auth_2fa.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/social_seed.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261210120000_site_social.sql
# Reapply before assertions: bindings and legacy rows must survive.
psql -X -v ON_ERROR_STOP=1 -f supabase/migrations/20261210120000_site_social.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/social.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/review_only/site_cosmetics.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/cosmetics.sql
bash supabase/tests/cosmetics_concurrency.sh
bash supabase/tests/social_concurrency.sh
psql -X -v ON_ERROR_STOP=1 -f supabase/review/site_chat.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/review/site_chat.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/chat.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/review/content_sync.sql
# Reapplication must preserve flags, owned configs and queue state.
psql -X -v ON_ERROR_STOP=1 -f supabase/review/content_sync.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/tests/content.sql
psql -X -v ON_ERROR_STOP=1 -f supabase/review/content_sync.sql
psql -X -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
  if not (select enabled from lunarix_private.content_settings where singleton)
    or (select count(*) from lunarix_private.content_configs) <> 50
    or (select count(*) from lunarix_private.content_queue) <> 100
    or not exists(select 1 from lunarix_private.content_queue where status='installed' and attempt=2)
  then raise exception 'Content migration reapplication lost state'; end if;
end $$;
SQL
bash supabase/tests/content_concurrency.sh
echo 'PASS: migrations and apply_live*.sql match byte-for-byte; local PostgreSQL 17 only'
