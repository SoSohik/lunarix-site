# Private content and startup queue (review only)

## What a config is

A schema-v1 portable **loadout manifest** pins exact Modrinth project, version and filename IDs.
It is not an import of arbitrary Minecraft/Java module settings. Browser drafts are private
per signed-in UID (guest drafts stay separate), in that browser's local storage only.
JSON import/export is capped at64KiB and excludes URLs, directories, tokens and arbitrary files.
Saving a cloud config does not enqueue it. Queued does not mean installed.

The UI uses the existing Candy Orbit tokens and UA/EN/RU copy. Public Modrinth search is filtered
by Minecraft version/loader and specific files are selected explicitly. CurseForge remains
unavailable without an owner-managed integration/secret; no legacy keys are extracted.
Required-dependency versions are rejected, even if dependencies are separately selected: this
release deliberately does not infer dependencies, fabric-api versions or transitive closures.
Mods/resource packs have upstream licenses; Lunarix does not mirror or relicense them.

## Trust boundaries

1. Supabase Auth JWT owns cloud rows and queue rows by immutable UID, not nickname. Existing
   second-factor guard applies. These new tables do not read or revoke legacy `cloud_configs`.
2. Browser calls `content-queue` with `kind`, exact `target` and `selection` or `document` only.
3. Edge verifies the user through Auth `/user`, then calls `content_sync/authorize_enqueue`
   **as that user**, including second-factor/queue gate and10/min request budget before catalog
   work. It never forwards a caller UID as proof of ownership.
4. Server reads only fixed `api.modrinth.com/v2/project/<id>` and `/version/<id>` endpoints,
   with redirects refused, bounded streaming JSON and timeout. It independently validates
   project type, version's project, exact Minecraft/loader, selected filename, byte size and
   SHA512. Artifact URLs must equal the exact fixed `cdn.modrinth.com/data/.../versions/...`
   path for the chosen IDs. All required dependencies are rejected rather than silently added.
5. Only service-role `content_enqueue_resolved` may persist resolved metadata; SQL revalidates
   exact selection projection/target/path/hash/size and owner quota under UID serialization.
   Max64 artifacts,200MiB each,2GiB per item; pending responses also respect the64-file/2GiB total budget. No browser direct queue insert.
6. Authenticated launcher calls sealed `content_sync` actions `pending` and `ack` alongside
   (not replacing) `social_rpc`. Pending is filtered by exact1.21.11 Fabric target. Queue starts
   at attempt1; explicit failed-item retry increments it. ACK includes ID+attempt, is owner-only,
   rejects stale attempts and is idempotent for matching terminal state.

## Launcher companion

See the companion [launcher startup-consumer PR8](https://github.com/SoSohik/lunarix-launcher/pull/8) (stacked on authenticated-social,
which is itself stacked on Rust launcher PR5). It does not create an EXE release.

The consumer verifies bounded streamed bytes and SHA512, disallows redirects/arbitrary paths,
rejects symlink ancestors, and stages files with atomic no-clobber publication. Existing different
files fail without overwrite; existing identical files form a durable replay receipt. ZIPs remain
archives, JARs are not executed by the installer. A config manifest is saved under trusted
`lunarix-configs/<queue UUID>.json`; mods and resource packs go under the trusted game directory.
ACK occurs after all relevant files/manifest are durable. Lost ACK safely replays matching local
files next startup. A failed batch can leave already-installed verified files; it does not roll
back/delete files or report success. No automatic resource-pack activation or game-settings edit.

## Approval/cutover boundary — nothing here has been applied

- Review-only SQL and fixture tests are code for review, not evidence of production migration.
- Queue is disabled by default and missing RPC is shown as unavailable, not an empty cloud.
- Before enabling: review SQL separately, confirm launcher compatibility/native Windows tests,
  approve deployment of Edge function and its strict `CONTENT_QUEUE_ALLOWED_ORIGINS`, validate
  authenticated rollout on test accounts, then approve enabling the private queue gate.
- Edge uses built-in `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; the latter
  exists only server-side and is never bundled into the website or passed to launcher/frontend.
- `verify_jwt = true` remains enabled. No API secrets, production credentials or real customer
  messages are needed for local tests.
- No migration, grant change, binding insert, production write, merge, deploy or release is
  authorized by this PR. Subscription constraints/custom bans remain out of scope.

## Proof / limits

`pnpm test` includes content protocol/frontend adapter tests and Edge resolver/handler tests.
`pnpm lint`, `pnpm typecheck` (including Edge source), `pnpm build` cover the complete source.
The existing disposable PostgreSQL17 harness exercises review-only SQL, UID isolation,
second factor, service-role boundary, queue disablement, dedup, stale/idempotent ACK and races.

Fixture-only browser flow uses the actual local navigation/login/editor controls with all
external network blocked: guest save/reload/export/import, UID draft isolation, cloud save/load/
delete confirmation, exact catalog selection, disabled queue, UA/EN/RU mobile and logout.
No claim of real-account cloud sync, live Edge deployment or native Windows end-to-end validation.
