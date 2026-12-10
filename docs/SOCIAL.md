# Website friends: shared contract and required cutover

**Review-only backend. Nothing here applies SQL or deploys.** The website can
ship a truthful "waiting for a secure server connection" state independently.
Real social actions require the coordinated backend + launcher work below.

The exact launcher follow-up (files, command mapping, JWT rotation/retry rules,
UI changes, test matrix and staged rollout) is specified in
[`LAUNCHER_SOCIAL_ADAPTER.md`](LAUNCHER_SOCIAL_ADAPTER.md). It is not implemented
or tested launcher code and does not touch the updater.

## Source inspected

Website `main` at `32d64c5` after Candy Orbit merge #3 (2026-12-10).
Launcher Rust branch `feat/launcher-rust` (#5), inspected at `3409a918`,
`launcher-rust/src/social.rs`, `auth.rs`,
`commands.rs`, `ui/tabs-social.js`; Python `core/cloud_configs.py` and
`core/supabase_auth.py`. The Rust auth uses Supabase Auth like the website,
but the social transport sends the **anon key**, not the user's access JWT.
It uses `friend_requests(sender, receiver, status, id, created_at)` and
legacy `accounts` for the directory. Usernames are not authenticated row
ownership. This is why the website does not copy its direct-table calls.

No production accounts, emails, password hashes, friend graphs or private
metadata were queried to research or test this change.

## UI and backend boundary

Cabinet → Friends & community (behind existing login/ban/2FA UI gates):

- friends, incoming and sent requests;
- username prefix search, 2–64 characters, at most 20 verified players;
- send / accept / decline / cancel / remove (with remove confirmation);
- public profile preview: avatar, display name, bio;
- refresh, busy, success, empty, stale, network, missing backend and unlinked
  identity states; UA/EN/RU, mobile and reduced motion.

`createSupabaseSocial` uses the existing signed-in Supabase client and
`site_social(p_action, p_target, p_id)`. No service-role key in the client.
No `accounts` query and no fallback to anonymous endpoints. It only returns
public player fields and the caller's own request rows. No online/presence
badges, local game friends or invented synchronized data. Refresh is manual.
The launcher keeps its local `friends.json` concept separate; not synchronized.

`overview` returns `{linked, me, requests:[{id,sender,receiver,status}], truncated}`.
`search` returns `{players:[{username,display_name,bio,avatar_path}]}`.
`send`, `accept`, `delete` return `{ok:true}` or an allowlisted error.
IDs are opaque strings (SQL compares `id::text`; bigint and UUID work).
`delete` is decline/cancel/remove according to row state and caller.
Errors cannot leak raw server responses.

## Ownership / privacy contract

The migration uses the **same existing launcher friend_requests rows**, not a
second social store. It requires that table; it does not guess its live DDL.
The local fixture matches columns the launcher code uses; actual live schema
and policies have NOT been inspected. Owner review is mandatory before applying.

An owner-only `lunarix_private.community_identities(user_id, nickname)` binding
connects an Auth UID to an existing launcher community name. No automatic
backfill and no self-claim endpoint. A matching `profiles.username` or editable
`auth.users.raw_user_meta_data.username` is **not ownership proof**. Bindings
are private, case-insensitively unique and are not changed when a web display
name/handle changes. Search only returns explicitly verified bindings.

`site_social` derives the actor from `auth.uid()` and this binding, never a
caller-provided sender. Every operation requires `second_factor_ok()` on the
server. Only the receiver can accept a pending row. Either participant can
delete; a nonparticipant cannot read, accept or delete it. Pair locking and a
canonical case-insensitive unique index stop reverse/cross-device duplicates.
No request is silently auto-accepted.

Direct table privileges for `PUBLIC`, `anon`, `authenticated` are revoked and
a restrictive deny policy prevents existing permissive RLS from reopening
access. The narrow SECURITY DEFINER RPC has an empty search_path and no dynamic
SQL. Only authenticated callers can execute it. Owner/service maintenance is
unchanged. No security rule is weakened. This **intentionally breaks the old
anonymous social transport**; do not apply without the coordinated cutover.

## Production approvals / remaining work

1. Review actual friend_requests DDL, ownership, constraints, grants, policies
   and all external consumers. Confirm `id` has a default, columns match and
   `created_at` exists. Review any case-insensitive duplicate pairs: the index
   refuses migration rather than deleting data. Existing legacy graph ownership
   has not been audited or proven trustworthy.
2. Agree and implement an ownership verification / identity recovery process.
   Populate bindings only after proving both Auth and legacy account ownership;
   never bulk-link by equal names. No live bindings are included here.
3. Update launcher social transport to send current Auth access JWT and reuse
   this RPC (including verified `me`, not mutable metadata). Directory comes
   from RPC, not `accounts`. Old binaries cannot use anonymous social endpoints
   after cutover; decide upgrade/compatibility communication first.
4. Approve and apply `20261210120000_site_social.sql` (same bytes as
   `apply_live_social.sql`) via an owner-controlled change window. No frontend
   key or backend secret needs to be added.
5. With consenting test accounts, verify bidirectional site↔launcher requests
   and session refresh/2FA against staging, then separately approve production
   deployment. No live-account/end-to-end claim is made by local tests.

Subscription and ban administration remain outside this change and paused.
The existing cabinet ban screen is preserved; this RPC adds no ban mutation.

## Reproduce

```sh
pnpm install --frozen-lockfile
pnpm exec vitest run src/lib/api/social.test.ts
pnpm lint && pnpm typecheck && pnpm test && pnpm build
PG_BIN=/usr/lib/postgresql/17/bin bash supabase/tests/run.sh
# Local fixture browser only; blocks all non-local requests:
VITE_MOCK=1 pnpm build
pnpm preview --host 127.0.0.1
uv run --with playwright python scripts/browser_social.py after
# Stop preview before rebuilding; then restart it for the non-mock adapter:
pnpm build
uv run --with playwright python scripts/browser_social_rpc.py
```

PostgreSQL script creates a socket-only temporary cluster; it accepts no
production database URL. CI `Social security` runs all SQL assertions too.
Browser script seeds synthetic `.invalid` users, then logs in using the UI;
the normal production backend never sees these data.
