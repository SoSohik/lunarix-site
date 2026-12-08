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
`DEMO-365D`, `DEMO-LIFETIME` (each once).

## Backend contract

See the job's `CONTRACT.md`. The site uses:

- `public.plans(id, days, price_uah, sort)`: plan list and prices (`null` price shows `—`).
- RPC `my_subscription()` -> `{active, plan, days_left, expires_at}`; `days_left = -1` is forever.
- RPC `redeem_key(p_code)` -> same shape, plus `error: 'invalid_or_used_key' | 'rate_limited'`
  (and `retry_after_seconds`) instead of throwing.
- Edge function `create-checkout {plan}` -> `{url}`. Until it exists (or returns no https url)
  the buy buttons show "оплата скоро".

All backend access goes through one interface, `Backend` in `src/lib/api/types.ts`.

## Deploy

`.github/workflows/pages.yml` is manual (`workflow_dispatch`). Enable Pages (Source: GitHub
Actions), set repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then run it.
In Supabase Auth settings add the site URL to the redirect allow-list for email confirmation.
