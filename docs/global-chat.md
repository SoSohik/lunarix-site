# Global chat — review scope, not a live-backend announcement

## Website
- `#/chat`, reachable through the header and its mobile menu, UA/EN/RU.
- Signed-in users only. Every RPC also checks Auth UID and `second_factor_ok()`.
- React text nodes, never HTML rendering. Body 1–500 Unicode characters; latest 100 messages.
- Poll every 8 seconds while visible; one read in flight; online reconnect refresh.
  Each refresh replaces the bounded snapshot, deduplicated by decimal message ID.
- A send attempt keeps its UUID across uncertain failures; explicit retry only (no automatic
  write retries). Draft is kept after errors. Changed text creates a new attempt.
- Logout/account switch unmounts the room, discards its history/draft and ignores old responses.
- Mock mode is an explicitly labelled, ephemeral, per-tab demo with fake users/messages only.

## Review-only backend
`supabase/review/site_chat.sql` is deliberately **outside migrations/**. The existing disposable
SQL test runner loads it locally only. No live Supabase query/write or real message was needed.
There is no automatic apply workflow. Production application requires separate exact-scope approval.

RPC: `site_chat(p_action text, p_body text default null, p_nonce uuid default null)`.
Actions `history` and `send`; returns `{messages:[{id,author,body,created_at}]}` or
`{message:{id,author,body,created_at}}`, otherwise `{error}` (rate limit also gives a retry hint).
The UID and nonce stay private; author is a server-derived website profile username snapshot.
It is **not** an owner-verified launcher nickname or a verified badge.

Private table: `lunarix_private.chat_messages`; no direct client schema/table/sequence privileges,
RLS enabled, empty security-definer search path. Per-UID advisory lock serializes nonce lookup
and rate enforcement: at most one fresh message per 3 seconds and 20 per minute.
Exact nonce retry returns the original message; changed body with the same nonce fails closed.
LF/TAB normalize to spaces on the server; other controls rejected. IDs serialize as strings.

No legacy `cloud_configs(name=global_chat)` read, import, write or blanket revoke. Other configs
and resource packs are untouched. Legacy spoofable authors cannot establish trusted ownership.
No binding insertion or identity/grant/migration changes have been applied to production.

## Approval / rollout gates
- Review private-store permissions, retention/moderation policy and operational limits before enabling.
  Storage retention is not automatic in this proposal; history reads alone are bounded to 100.
- Existing subscription/custom-ban behaviour is intentionally unchanged (paused scope).
- Stage with synthetic accounts and verify real Auth/MFA, two browsers, reconnect and network loss.
- Apply only the separately approved chat contract; missing RPC shows a translated pending state.
  Do not apply the unrelated social legacy-revoke cutover as a prerequisite.
- No merge, deployment, production migration/grant change or real message sent by this task.

## Launcher-chat follow-up (not implemented here)
1. Replace legacy anonymous `cloud_configs` chat transport with a separately sealed, JWT-authenticated
   `site_chat` endpoint beside `AuthManager::social_rpc`; never expose tokens or overwrite AuthManager.
2. Derive identity from UID; do not trust mutable legacy nicknames or import anonymous message authors.
   If displaying launcher nicknames, require independently owner-verified bindings, not equal names.
3. Reuse one nonce per uncertain send; no automatic uncertain-write retry; bound history/body,
   serialize refresh and refresh tokens once on 401 only, not arbitrary errors.
4. Prove two-account ownership, MFA, rate limit, duplicate/reconnect and hostile-text rendering on a
   disposable DB + launcher UI; native Windows launcher chat remains untested.
5. Agree coordinated legacy retirement and exact approved privileges without breaking configs/packs.
