# Lunarix site

Landing, subscription pricing and account cabinet for **Lunarix Client** (Minecraft 1.21.11).
Vite + React + TypeScript + framer-motion, Supabase Auth (same accounts as the launcher).
Static SPA for GitHub Pages under `/lunarix-site/` (hash routing: `#/auth`, `#/cabinet`).

## Run

```bash
pnpm install
cp .env.example .env.local   # fill VITE_SUPABASE_ANON_KEY, or leave empty for demo mode
pnpm dev
pnpm lint && pnpm typecheck && pnpm test && pnpm build
```

**Demo mode**: with no Supabase env (or `VITE_MOCK=1`) the site runs on an in-browser fake
backend (`src/lib/api/mock.ts`). Demo keys: `DEMO-30D`, `DEMO-90D`, `DEMO-180D`,
`DEMO-365D`, `DEMO-LIFETIME` (each once). Every demo confirmation / 2FA code is `123456`;
emails ending in `@banned.demo` / `@banned-forever.demo` show the ban screen.

## Backend contract

See the job's `CONTRACT.md`. The site uses:

- `public.plans(id, days, price_uah, sort)`: plan list and prices (`null` price shows `—`).
- RPC `my_subscription()` -> `{active, plan, days_left, expires_at}`; `days_left = -1` is forever.
- RPC `redeem_key(p_code)` -> same shape, plus `error: 'invalid_or_used_key' | 'rate_limited'`
  (and `retry_after_seconds`) instead of throwing.
- Edge function `create-checkout {plan}` -> `{url}`. Until it exists (or returns no https url)
  the buy buttons show "оплата скоро".

- Profiles (`supabase/migrations/20261209120000_profiles.sql`): RPCs `my_profile`,
  `username_available`, `set_username`, `email_available`; table `profiles` (own-row update of
  `display_name`, `bio`, `avatar_path`); bucket `avatars` (`<user id>/avatar.png`).
- Auth codes + 2FA (`20261209130000_auth_2fa.sql`, Edge Function `email-2fa`): signup and email
  change by 6-digit code, authenticator app (Supabase MFA) or code to email at each login.
  Shared flow for site/launcher/admin: `docs/auth-flow.md`.
- Ban: `my_active_ban()` from SoSohik/lunarix-admin (missing = not banned).

Live apply steps (owner approval only): `supabase/LIVE_CHANGES.md`.

All backend access goes through one interface, `Backend` in `src/lib/api/types.ts`.

## Deploy

`.github/workflows/pages.yml` is manual (`workflow_dispatch`). Enable Pages (Source: GitHub
Actions), set repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then run it.
In Supabase Auth settings add the site URL to the redirect allow-list for email confirmation.

## Private content (review only)

`#/content` provides browser-local loadout drafts, JSON import/export, private cloud configs,
Modrinth mods/resource packs and a gated next-launch queue. See [the content contract](docs/CONTENT_SYNC.md).
Backend SQL/Edge deployment and queue enablement require separate owner approval; no automatic cutover.

## Web fitting room

Public local skin/cape previews at `#/cosmetics`: see [docs/COSMETICS.md](docs/COSMETICS.md). Local previews stay separate from authenticated owned-only equipment. See [account equipment contract](docs/COSMETICS_ACCOUNT.md); backend is review-only and in-game sync is not connected.
