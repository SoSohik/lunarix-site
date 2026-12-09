# Lunarix auth flow (shared: site, launcher, admin) — draft, nothing applied live

Owner (site agent) keeps this file. Supabase project ref `bgbglvqfrfswopxukdga`.
Clients use only the anon/publishable key + the user's JWT. Never service_role in a client.
Migration with the SQL: SoSohik/lunarix-site `supabase/migrations/20261209130000_auth_2fa.sql`
(+ `supabase/functions/email-2fa`). REST paths below are relative to `https://<ref>.supabase.co`;
every call sends `apikey: <anon key>`, authed ones also `Authorization: Bearer <access_token>`.

## 1. Signup confirmed by a 6-digit email code
1. `POST /auth/v1/signup {email, password, data:{username}}` → no session (email not confirmed).
2. User types the code from the email:
   `POST /auth/v1/verify {type:"email", email, token:"123456"}` → `{access_token, refresh_token, user}`.
   (If a GoTrue version rejects `email`, retry once with `type:"signup"`.)
3. Resend (UI cooldown 60 s): `POST /auth/v1/resend {type:"signup", email}`.
4. Password login of an unconfirmed account fails with `email_not_confirmed` → show the code step,
   call resend, then verify as in 2.

## 2. Email change confirmed by code
1. `PUT /auth/v1/user {email:new}` (authed) → code goes to the NEW address
   (secure email change OFF, so the old address gets no second code).
   Pre-check: `POST /rest/v1/rpc/email_available {p_email}` → `true|false` (authed only).
2. `POST /auth/v1/verify {type:"email_change", email:new, token}` → new session with the new email.
3. Resend: `POST /auth/v1/resend {type:"email_change", email:new}`.

## 3. Two-factor at login (user picks ONE in settings: app or email)
After every password login (or session restore) call:
`POST /rest/v1/rpc/my_2fa_state {}` → `{totp:bool, email:bool, satisfied:bool}`.
If `satisfied=false`, block the app (no game launch, no account area) and ask for the code:

### 3a. Authenticator app (Supabase MFA TOTP, native)
- Login step: `GET /auth/v1/factors` comes inside the user object (`user.factors`, take the
  `factor_type=totp`, `status=verified` one) →
  `POST /auth/v1/factors/{id}/challenge` → `{id: challenge_id}` →
  `POST /auth/v1/factors/{id}/verify {challenge_id, code}` → new session with `aal: aal2`.
  supabase-js: `mfa.challengeAndVerify({factorId, code})`.
- Enroll (settings): `POST /auth/v1/factors {factor_type:"totp", friendly_name:"Lunarix"}` →
  `{id, totp:{qr_code (svg data URI), secret, uri}}`; show QR + secret; confirm with challenge+verify.
- Disable: `DELETE /auth/v1/factors/{id}` (needs an aal2 session).

### 3b. Code to email at each login (Lunarix, not native Supabase MFA)
- Send: `POST /functions/v1/email-2fa {}` (authed) → `{ok:true}` |
  `{error:"rate_limited", retry_after_seconds}` | `{error:"not_configured"}`. One code per 60 s,
  6 digits, valid 10 min, 5 attempts; only its SHA-256 hash is stored.
- Verify: `POST /rest/v1/rpc/verify_email_2fa {p_code, p_enable:false}` → `{ok:true}` |
  `{error:"invalid_code"|"expired"|"too_many_attempts"|"no_code"}`. Success marks THIS session
  (JWT `session_id`) as verified for 30 days; a new login = a new session = a new code.
- Enable (settings): send, then `verify_email_2fa {p_code, p_enable:true}`.
  Refused with `{error:"totp_enabled"}` while an authenticator is active (one method at a time).
- Disable: `POST /rest/v1/rpc/set_email_2fa {p_enabled:false}` (needs `satisfied`).

### Server-side gate
`lunarix_private.second_factor_ok()` = (no verified TOTP factor OR JWT `aal=aal2`) AND
(email 2FA off OR this session verified). Already enforced on: profile edits, username change,
email_available, 2FA settings. Proposed next (owner decision, after the launcher ships the code
step, else 2FA users on old launchers lose access): `my_subscription()` / `redeem_key()` return
`{error:"second_factor_required"}` when it is false.

## 4. Ban (contract owned by lunarix-admin)
`POST /rest/v1/rpc/my_active_ban {}` → row `{reason, banned_until|null}` or empty/null.
If a ban comes back: show "Ваш акаунт заблоковано, зверніться в підтримку" + reason + until
date (null = назавжди) and block everything else. Check right after login and on session restore.

## 5. Live config to apply only after the owner's yes
Management API `PATCH https://api.supabase.com/v1/projects/bgbglvqfrfswopxukdga/config/auth`
(owner's personal access token), body in `auth-config.json` next to this file.
Custom SMTP is required: the built-in Supabase mailer only delivers to the project team's own
addresses and ~2 emails/hour, so real players would never get codes.
