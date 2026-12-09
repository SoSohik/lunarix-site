# Proposed live changes (profiles, account, 2FA) — owner approval required

**Nothing here is applied to the live project (`bgbglvqfrfswopxukdga`).** Order matters.
Take a backup first. Never put the service_role key in the site or launcher.

1. **SQL: profiles** — run `supabase/apply_live_profiles.sql` as the database owner (SQL editor).
   Creates `public.profiles` (unique case-insensitive username, nickname, bio, avatar path),
   signup trigger on `auth.users`, backfill of existing users, RPCs `my_profile`,
   `username_available`, `set_username` (also writes `user_metadata.username`, which the
   launcher shows), `email_available`, the public `avatars` bucket (PNG only, 1 MiB) and
   own-file storage policies.
2. **SQL: 2FA** — run `supabase/apply_live_auth_2fa.sql`. Email-2FA tables (code hashes only),
   `second_factor_ok()` gate, `my_2fa_state`, `verify_email_2fa`, `set_email_2fa`,
   service-only `issue_email_2fa_code`, `admin_2fa_status`, `admin_reset_email_2fa`;
   restrictive policies so profile/avatar writes need a session that passed 2FA.
3. **Auth config** — `PATCH https://api.supabase.com/v1/projects/bgbglvqfrfswopxukdga/config/auth`
   with `supabase/auth-config.proposed.json` (fill the SMTP password = Resend API key and the
   sender address first; never commit them). Effect: signup needs the 6-digit code from the
   email (`{{ .Token }}` templates), email change confirmed by a code to the new address,
   TOTP MFA on, custom SMTP (the built-in mailer only reaches the project team, ~2 mails/h).
4. **Edge Function** — `supabase functions deploy email-2fa` (JWT verification stays on), then
   `supabase secrets set RESEND_API_KEY=… MAIL_FROM="Lunarix <no-reply@your-domain>"
   EMAIL_2FA_ALLOWED_ORIGINS=https://sosohik.github.io`.
5. **Ban RPC** — `public.my_active_ban()` comes from SoSohik/lunarix-admin. Until it exists the
   site shows nobody as banned.
6. **Check with a real test account**: signup → code → cabinet; edit nickname/username/bio/
   avatar; email change by code; enable authenticator app, log out, log in → app code; switch
   to email code; launcher login with the same account.

Proposed next, separate decision: make `my_subscription()` / `redeem_key()` refuse sessions
where `second_factor_ok()` is false, once the launcher has the 2FA step (otherwise players with
2FA on old launchers would lose access).

Rollback: a reviewed forward migration; dropping `public.profiles` loses names, bios and
avatar links.
