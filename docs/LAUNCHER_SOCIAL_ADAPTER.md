# Exact launcher adapter follow-up (specified, NOT implemented)

Scope: `SoSohik/lunarix-launcher`, a new branch based on the then-current
`feat/launcher-rust` / PR #5 head, inspected here at `3409a918`. No updater,
installer, release, version or download code. This document is an implementation
specification, not a tested launcher patch.

## 1. Keep JWTs inside `launcher-rust/src/auth.rs`

Add a sealed action enum (only `Overview`, `Search`, `Send`, `Accept`, `Delete`)
and `AuthManager::site_social(action, target: Option<&str>, id: Option<&str>)
-> Result<Value>`. Do not expose an arbitrary URL/RPC name or token getter to
Tauri/JS. Never call `Social::call` for friends again.

Implement alongside `send_email_code`, using existing `self.state.lock().await`,
`Self::token(&state)`, `self.request`, `rotate_locked`, `persist`. The token
must never be stored in `Social`, `AccountView`, a command response, browser JS,
logs or error messages. Hold the existing async session mutex through request,
401 rotation and retry so logout cannot race a write or resurrect a session.

Exact request:

```http
POST /rest/v1/rpc/site_social
apikey: <existing public anon key>
Authorization: Bearer <current session.access_token>
Content-Type: application/json

{"p_action":"overview","p_target":null,"p_id":null}
```

Use the enum to produce `p_action`. Obtain the actor exclusively from the RPC's
`me`/server binding; **never pass a sender, auth metadata username or account
name as proof of identity**. No active-subscription requirement is needed for
friends (same as existing social); do not call `require_active` as a shortcut.
Server `second_factor_ok()` is authoritative. Preserve existing UI ban handling;
do not change admin subscriptions/bans in this follow-up.

Retry policy: on **HTTP 401 only**, `rotate_locked(&mut state).await?`, obtain
the rotated token and retry once. `rotate_locked` already persists rotated
refresh tokens. Do not copy `check_locked`'s "retry any error" behavior: writes
must never be blindly replayed after a timeout/5xx (the first may have committed).
On network uncertainty, report a safe error and refresh overview on the next
explicit refresh; do not paint a success or duplicate a send.

Allowlist the website's error codes; localize safe messages, never expose
response bodies or tokens. HTTP 404/PGRST202/42883 means backend pending, not
empty data. `account_unlinked` means pending owner verification. A malformed
overview/search payload must be rejected, not converted to empty arrays.

## 2. Replace only friendship transport in `social.rs` / `commands.rs`

Add deserializable types:

```rust
struct FriendEdge { id: String, sender: String, receiver: String, status: String }
struct SocialOverview { linked: bool, me: Option<String>, requests: Vec<FriendEdge>, truncated: bool }
struct PublicPlayer { username: String, display_name: Option<String>, bio: String, avatar_path: Option<String> }
```

Keep wire IDs opaque strings (the SQL accepts legacy bigint or UUID). Validate
`status` to `pending|accepted`; no signed-in actor means no actionable graph.

| Existing Tauri command | Replacement operation |
| --- | --- |
| `friends_data()` | `auth.site_social(Overview,None,None)`; derive friends/incoming/outgoing from returned rows relative to returned verified `me` (case-insensitive); preserve `local`, `local_file` from `local_configs`; return `linked`, `truncated`, empty directory until searched |
| new `friends_search(query)` | `auth.site_social(Search,Some(query.trim()),None)`; 2–64 char validation; return only up to 20 public player results, no `accounts` query |
| `friend_request_send(target)` | `auth.site_social(Send,Some(target.trim()),None)`; sender is never an argument; success may return target for current toast compatibility |
| `friend_request_accept(id)` | normalize legacy numeric/string UI input into a string, validate max64; `auth.site_social(Accept,None,Some(id))` |
| `friend_request_delete(id)` | `auth.site_social(Delete,None,Some(id))`; same call for cancel or decline; server checks ownership |
| `friend_remove(name)` | prefer changing internal handler to take the accepted edge's **id** from overview; call Delete by id, never delete by caller-supplied name pair |

Preserve the public `friend_remove` command name if useful, but update its
argument to `{id}` in JS. Keep accepted edge IDs in the view (e.g.
`friends: [{id,user}]`); do not throw them away into `Vec<String>` and then
requery on a mutable name. Request rows can preserve current `{id,user}` shape.
`friend_request_send` need not auto-accept incoming requests.

Register new `friends_search` in the existing Tauri invoke handler in `src/lib.rs`.
Delete/unreference these old anonymous friendship methods from `Social`:
`friends`, `send_friend_request`, `accept_request`, `delete_request`,
`remove_friend`. The shared anonymous `Social::call` may remain for unrelated
configs/chat/packs; do not globally change its credential/behavior in this scope.
In particular do not leak the token to those unrelated endpoints by changing the
entire transport's bearer behavior.

## 3. `launcher-rust/ui/tabs-social.js`

- Rename “all registered users” to “find a player”; replace loading
  `accounts?select=username,created_at` with explicit debounced/submit search.
  Min2/max64, cap20, stale-response guard, query results cached only for current
  session. Keep local list filtering for existing friends/requests.
- Add pending/unlinked and load-failed states before rendering a zero-count
  empty list. Disable send/accept/decline/remove while an operation runs.
  Refresh after writes; on stale/duplicate response refresh too, without success
  toast. On 401/2FA/unlinked errors, clear previously displayed private rows.
- Use verified RPC `me` rather than `api.state.account.username` when identifying
  own requests. Store edge IDs for accepted friends and pass them for remove.
- Do not produce "offline" from absent presence. For friendship rows, hide the
  dot/status or label “status unavailable” unless a separately authenticated,
  authorized presence API is implemented. Do not copy `presenceOf`'s current
  missing→offline default as proof of synchronized presence.
- Optional public profile details use only returned `display_name`, `bio`,
  safe avatar URL from existing avatars bucket. Render textContent, no innerHTML.
- Keep “game friends (friends.json)” local and visibly separate; don't silently
  add/remove local game friends when cloud friendship changes.
- On logout/account change clear friend rows/search results, IDs and busy state.

## 4. Required tests before the follow-up can be called ready

Use existing fake HTTP harness in `auth.rs` and fixture Tauri bridge; no live
users or real requests.

1. Every friendship request uses session JWT, never anon bearer; its body has
   no sender/me. An auth metadata rename cannot change server `me`.
2. 401 rotates exactly once under the auth mutex, persists rotation, retries
   with new access JWT; logout waits and cannot be undone by queued refresh.
   A timeout/503 is not automatically replayed, especially `Send`.
3. Missing RPC, malformed data and unlinked identity cannot be presented as
   an empty successful graph. 2FA denial clears cached private UI.
4. Receiver-only accept; nonparticipant denial; sender cancel; receiver decline;
   either participant remove; self/duplicate/stale; reverse concurrent send
   against the local SQL harness; immutable ID-based remove.
5. Launcher→site and site→launcher flows against the **same disposable DB**:
   send, refresh other client, accept, refresh first client, remove, refresh
   second client; verify actual rows rather than optimistic UI only.
6. UI public search excludes emails/private metadata; missing presence stays
   unknown; local friends.json unaffected; logout clears session-specific rows.
7. `cargo fmt --check`, clippy `--all-targets -- -D warnings`, `cargo test`,
   existing JS/browser/native smoke checks; no updater/release files changed.

## 5. Staged rollout; no unsafe dual-access phase

1. Review actual legacy DDL/grants/policies and consumers read-only. Prepare a
   staging copy with synthetic rows and the review-only migration. Prove
   ownership mappings using an agreed owner-controlled procedure; never auto
   backfill from matching nicknames, editable metadata or public profiles.
2. Implement/test adapter on staging; publish neither this migration nor a
   release automatically. New launcher builds tolerate missing RPC with a
   truthful pending message and no anonymous fallback.
3. Owner chooses upgrade/maintenance policy for installed old binaries. There
   is **no secure transparent backward compatibility** for the nickname-only
   anonymous friends API. Leaving anonymous writes open beside the RPC would
   preserve impersonation and would not establish private/authenticated friends.
4. Only after explicit approval, coordinate client release, owner-reviewed
   identity bindings and access-tightening migration in a change window.
   Old binaries lose cloud social at that point; local friends.json unaffected.
5. With consenting staging accounts prove real bidirectional behavior; separate
   approval for production data migration/deployment remains required.

No step above has been applied to production or to the launcher repo here.
