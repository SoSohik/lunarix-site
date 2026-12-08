# Lunarix subscription prototype (review only)

**Nothing here has been applied to the live Supabase database or deployed.**
Use Supabase Auth email/password; legacy `public.accounts` nickname/password
accounts are not migrated. Existing Auth users at the first apply get lifetime.
Later signups start without a subscription and redeem a key.

## Local tests (no secrets or network database)

Install PostgreSQL **17**, `psql`, Bash and ripgrep. Run:

```sh
bash supabase/tests/run.sh
# Optional disabled-checkout stub checks, with Deno installed:
deno test supabase/functions/create-checkout/index_test.ts
deno check supabase/functions/create-checkout/index.ts
deno lint supabase/functions/create-checkout/
```

The SQL runner starts/discards its own socket-only cluster and minimal Auth shim.
It checks lifetime, whole-day rounding, expiry, extension, single-use keys,
durable throttling, own-row RLS, denied writes/private helpers/admin functions,
anonymous plan access and safe reapply. This is not the full Supabase/Auth/
PostgREST stack. Run as a normal user, or root with the `postgres` OS user.

## Client contract

With the user's access JWT (`Authorization: Bearer …`) and the public anon/
publishable key in `apikey`:

- `POST /rest/v1/rpc/my_subscription`, body `{}`.
- `POST /rest/v1/rpc/redeem_key`, body `{"p_code":"<activation code>"}`.
- Success: `{active, plan, days_left, expires_at}`. `days_left=-1` is
  **Назавжди**, otherwise whole remaining days (ceil, minimum zero). Expiry
  is authoritative server time, down to seconds; no daily decrement task.
- Failed redemption returns the same object **plus** `error`:
  `invalid_or_used_key` or `rate_limited` (also `retry_after_seconds`).
  **Check `data.error`, not only HTTP success.** Returning instead of throwing
  makes failed attempts commit. Limit: 10 attempts/user/10 minutes.
- List plans via `GET /rest/v1/plans?select=*&order=sort`. NULL prices are
  unconfigured, never free; do not show a working payment button.

No service-role key belongs in the website or launcher. Admin grant is
`public.admin_grant(p_email, p_plan)`, execute-granted only to `service_role`
(and the database owner). Both grant and redemption extend from the later of
now/expiry; shorter grants never remove lifetime. A timed key redeemed by a
lifetime user is consumed but does not change their lifetime.

## Activation codes / payment placeholder

Only a trusted operator creates rows in `public.subscription_keys`. Use
cryptographically random codes of at least 128 bits (e.g. 32 random hex
characters), uppercase without surrounding whitespace; never predictable
sequences. Deliver codes privately. Fixture codes in tests are **not real keys**.
Users cannot read, insert or update this table; redeem is atomic and single-use
even across concurrent callers. `redeemed_at` keeps a code consumed when a user
is deleted. Per-user throttling is basic prototype protection, not a substitute
for API/WAF limits and abuse monitoring.

`create-checkout` is a **disabled stub**, returning HTTP 503,
`{url:null,error:"checkout_not_configured"}`. No provider, price, order,
webhook or entitlement change exists. `CHECKOUT_ALLOWED_ORIGINS` is a
comma-separated exact origin allowlist (empty denies browser origins).
Gateway JWT verification stays enabled; the stub only checks header presence
and is not a JWT verifier. Do not deploy it as a payment implementation.

## Proposed live apply — explicit owner approval required

1. Review `supabase/apply_live.sql` (byte-identical to the migration) and take a
   Supabase backup/export. Confirm the target is the intended database.
2. Check existing Auth users and the legacy-account transition with the owner.
   **Only current `auth.users` are seeded.** Players with only legacy nickname
   accounts must register through Supabase Auth; there is no implicit identity
   matching.
3. **Only after explicit approval**, apply the single file as database owner.
   It runs atomically, creates policies/grants and requests PostgREST reload.
   The one-off seed marker prevents later signups getting lifetime on reapply.
   Operator-edited prices are preserved on reapply.
4. With a real test account, check the Auth login → plan list → redeem → launcher
   access flow. This has not been exercised on the deployed stack.

This prototype does not repair arbitrary pre-existing incompatible tables/
policies, support recurring billing/refunds, or migrate legacy credentials.
Reapplying is supported for this exact schema, not an automatic schema reconciler.
Rollback requires a reviewed forward migration; dropping tables loses entitlements.

Client-only launcher gates are bypassable, and public GitHub jar assets remain
public. Actual distribution protection needs private artifact storage/server-side
authorization and short-lived signed download URLs; game/server access should
also validate entitlement independently where applicable.
