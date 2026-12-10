# Content sync — review-only SQL contract

**Not deployed. Do not apply this migration or enable the queue without separate
owner approval.** Tests create and destroy their own socket-only PostgreSQL 17;
they accept no production connection URL. Existing CI runs `supabase/tests/run.sh`
and therefore includes this suite. No identity mapping, ban policy, legacy
`cloud_configs` data/grants, or production data is changed.

## Trust boundary

`supabase/review/content_sync.sql` (deliberately outside automatic migrations)
creates private UID-owned configs, queue,
rate counters, and a singleton feature flag defaulting to false. All tables have
RLS and no direct rights for anon/authenticated/service_role. Definer RPCs have
an empty fixed search path and explicit schema references; private helpers are
not executable by API roles. Installation is idempotent and does not reset state.

Authenticated callers use `public.content_sync(p_action text,
p_payload jsonb default '{}')`. Every action checks `auth.uid()` and the existing
`second_factor_ok()`; no legacy nickname binding is required. No new ban schema
is invented. JSON errors are safe site-compatible `{error: code}` values.

| Action | Payload | Result |
| --- | --- | --- |
| status | `{}` | `{enabled}` (false by default) |
| list_configs | `{}` | `{configs:[{id,name,document,updated_at}]}` |
| save_config | `{document,id?}` | `{config}`; supplied ID must belong to caller |
| delete_config | `{id}` | `{ok:true}` or `not_found` |
| authorize_enqueue | `{}` | `{enabled:true}`; gate + 10/min per UID before resolver fetch |
| list_queue | `{}` | `{items:[{id,kind,target,status,attempt,error}]}` |
| retry | `{id,attempt}` | `{ok:true}`; only matching failed attempt becomes pending +1 |
| pending | `{minecraft,loader}` | `{enabled,items:[{id,kind,target,document,files,attempt}]}` |
| ack | `{id,attempt,status,error?}` | `{ok:true}`; status installed/failed only |

Configs can be stored/exported with other valid numeric-dotted MC versions and
known loaders. Queue requests currently permit only `1.21.11` / `fabric`.
When disabled, pending returns `{enabled:false,items:[]}`; queue list/retry/
authorization/enqueue return `queue_disabled`. Config storage remains usable.
ACK remains usable when disabled so an in-flight installation can finish.
Non-config pending items omit `document` (consumers must use `kind`).
Pending returns an oldest-first prefix of at most 20 exact-target pending rows,
whose combined file count never exceeds 64 and combined file sizes never exceed
2GiB (2147483648 bytes). Each valid item fits individually, so ACKing the returned prefix makes later items available;
an accumulated queue cannot wedge the launcher's per-response download budget.
No installed or failed rows leak into it. Total queue history is bounded at
100 rows per UID.

ACK is idempotent for the same UID, ID, attempt and terminal status; the first
error is retained on repeats. A conflicting status, old attempt or foreign ID
returns `stale_request`. Failed error codes match `[a-z][a-z0-9_]{0,63}`; paths,
URLs, diagnostics and stack traces must never be sent. Attempt starts at 1;
retry has a lifetime cap of 100 and never applies to installed/pending rows.
Queue rows are not marked downloading by polling, avoiding stranded claims.

## Trusted resolver commit

Only `service_role` can execute
`public.content_enqueue_resolved(p_user_id uuid,p_request jsonb,p_files jsonb)`.
The resolver must validate the user's JWT, call `content_sync`'s
`authorize_enqueue` **as that user** before upstream fetches, and derive the UID
from that authentication, never the request body. `status` is a read, not a rate
authorization. The trusted service commit does not itself possess the user JWT;
it cannot independently attest the earlier second-factor check.

`p_request` is exactly `{kind:'config',target,document}` or
`{kind:'mod'|'resourcepack',target,selection}`. `p_files` has at most 64 entries,
each exactly `{kind,project_id,version_id,file_id,url,sha512,size}`. SQL checks:

- exact keys and JSON types; schema_version numeric 1; trimmed nonempty config
  name <=64 with no controls; document <=64KiB; arrays <=50 each / <=64 combined;
  unique selected project IDs per category; vanilla has no mods;
- project/version IDs: 8 ASCII alphanumerics; filename <=180 ASCII characters,
  safe literal basename, no `..`, `.jar` for mods and `.zip` for resource packs;
- known loader and numeric dotted MC string <=24; config target equals request;
- exact selected-file projection, rejecting missing/extra/duplicate files and
  case-insensitive destination collisions within each category;
- exact literal `https://cdn.modrinth.com/data/PROJECT/versions/VERSION/FILENAME`,
  not percent-encoded paths, alternate hosts, URL parameters or arbitrary URLs;
- SHA-512 128 hex digits and integer size 1..209715200 (200MiB), with the
  aggregate item size capped at 2147483648 (2GiB).

SQL validates the resolver's projection; only the resolver can prove Modrinth
compatibility, dependencies, authoritative URL/hash/size and upstream ownership.
The launcher must still verify hash/size, stage atomically, reject path/symlink/
archive traversal, never overwrite existing local content, and never execute
downloaded JARs. Queueing does not mean browser files are installed on the PC.

## Bounds and concurrency

A shared per-UID transaction advisory lock serializes writes, quotas, rate
decisions and terminal transitions across both RPCs. JSONB request equality
deduplicates identical pending/installed requests regardless of object-key order;
file-list ordering does not create another item. A failed item may be explicitly
retried or a new request queued. No uncertain-write automatic replay is needed.

Fixed-window limits per UID: resolver authorization 10/min, new service commits
10/min, config saves 30/min, retries 10/min. Rejected rate decisions are counted;
identical enqueue dedup returns its existing ID without spending commit quota.
Storage: 50 configs and 100 queue rows total per UID (including terminal rows).
There is deliberately no automatic history purge or client delete-queue action;
future retention changes require review. The flag has no user-facing enable RPC.

## Verification

```
PG_BIN=/usr/lib/postgresql/17/bin bash supabase/tests/run.sh
```

The harness rejects other PostgreSQL major versions and creates a new cluster
with `listen_addresses=''`. It applies this migration twice, exercises existing
legacy suites, then content assertions and parallel-session races. Content tests
cover unauthenticated/2FA rejection, absence of nickname requirements, private
ACL/RLS and function ACLs/search paths, disabled gate, cross-UID read/write/ACK/
retry isolation, config storage/export targets, strict malformed inputs and CDN
projection rejection, ACK idempotency/staleness, dedup, rate and storage quotas.
Parallel sessions prove one identical enqueue row, exactly one retry increment,
and at most ten resolver authorizations from twelve simultaneous requests.
Two pending 2GiB items return one at a time, with the second available after ACK.
50-file + 14-file + 1-file pending items return the first 64 files, defer the
65th, never skip an over-budget older row, and expose deferred items after ACK.

No Supabase production migration, grant, binding, account, or live download is
part of this verification. Real accounts, Edge deployment and native Windows
installation are outside this SQL-only change.
