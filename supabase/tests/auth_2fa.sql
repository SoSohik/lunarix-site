\set ON_ERROR_STOP on
-- Users from profiles_seed.sql: 10 (Steve) and 14 (Alex_99).
\set u10 '00000000-0000-0000-0000-000000000010'
\set s1 '{"sub":"00000000-0000-0000-0000-000000000010","aal":"aal1","session_id":"11111111-1111-1111-1111-111111111111"}'
\set s2 '{"sub":"00000000-0000-0000-0000-000000000010","aal":"aal1","session_id":"22222222-2222-2222-2222-222222222222"}'

-- Anonymous and plain users cannot mint codes or read 2FA tables.
set role anon;
do $$ begin
  begin
    perform public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010');
    raise exception 'anon issue allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.my_2fa_state();
    raise exception 'anon state allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = :'u10';
set request.jwt.claims = :'s1';
do $$
declare r jsonb;
begin
  begin
    perform public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010');
    raise exception 'user issue allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from lunarix_private.email_2fa_codes;
    raise exception 'private table readable';
  exception when insufficient_privilege then null; end;
  r := public.my_2fa_state();
  assert r = '{"totp":false,"email":false,"satisfied":true}'::jsonb, 'no 2FA = satisfied';
  assert public.verify_email_2fa('000000')->>'error' = 'not_enabled', 'login verify needs it on';
  assert public.verify_email_2fa('000000', true)->>'error' = 'no_code', 'no code yet';
  assert public.set_email_2fa(true)->>'error' = 'use_verify', 'enable only via code';
end $$;
reset role;

-- Edge Function path (service_role) issues a code; resend is throttled.
create temp table issued (code text);
grant all on issued to authenticated, service_role;
set role service_role;
do $$
declare r jsonb;
begin
  r := public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010');
  assert r->>'code' ~ '^[0-9]{6}$' and r->>'email' = 'p10@example.invalid', 'code issued';
  insert into issued values (r->>'code');
  r := public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010');
  assert r->>'error' = 'rate_limited' and (r->>'retry_after_seconds')::int between 1 and 60, 'resend throttle';
end $$;
reset role;
do $$ begin
  assert (select code_hash <> (select code from issued) and length(code_hash) = 64
    from lunarix_private.email_2fa_codes where user_id = '00000000-0000-0000-0000-000000000010'),
    'only the hash is stored';
end $$;

-- Wrong code counts an attempt; right code enables email 2FA for this session.
set role authenticated;
set request.jwt.claim.sub = :'u10';
set request.jwt.claims = :'s1';
do $$
declare c text := (select code from issued);
begin
  assert public.verify_email_2fa(case when c = '123456' then '654321' else '123456' end, true)->>'error' = 'invalid_code', 'wrong code';
  assert public.verify_email_2fa(c, true)->>'ok' = 'true', 'enabled';
  assert public.my_2fa_state() = '{"totp":false,"email":true,"satisfied":true}'::jsonb, 'this session passed';
  assert public.verify_email_2fa(c)->>'error' = 'no_code', 'code is single use';
end $$;

-- A new login session is locked until it passes the code.
set request.jwt.claims = :'s2';
do $$
declare n integer;
begin
  assert not public.second_factor_ok(), 'new session locked';
  assert public.set_username('Locked')->>'error' = 'second_factor_required', 'username gated';
  assert public.set_email_2fa(false)->>'error' = 'second_factor_required', 'cannot turn off while locked';
  update public.profiles set bio = 'locked' where user_id = '00000000-0000-0000-0000-000000000010';
  get diagnostics n = row_count;
  assert n = 0, 'profile edit gated';
  begin
    perform public.email_available('x@example.invalid');
    raise exception 'email check not gated';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values ('avatars', '00000000-0000-0000-0000-000000000010/avatar.png');
    raise exception 'avatar upload not gated';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Attempts cap and expiry.
update lunarix_private.email_2fa_codes set sent_at = now() - interval '2 minutes';
truncate issued;
set role service_role;
do $$ begin
  insert into issued values (public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010')->>'code');
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = :'u10';
set request.jwt.claims = :'s2';
do $$
declare c text := (select code from issued); w text;
begin
  w := case when c = '111111' then '222222' else '111111' end;
  for i in 1..5 loop
    assert public.verify_email_2fa(w)->>'error' = 'invalid_code', 'wrong ' || i;
  end loop;
  assert public.verify_email_2fa(c)->>'error' = 'too_many_attempts', 'capped even for the right code';
end $$;
reset role;
update lunarix_private.email_2fa_codes set attempts = 0, expires_at = now() - interval '1 second';
set role authenticated;
do $$ begin
  assert public.verify_email_2fa((select code from issued))->>'error' = 'expired', 'expired';
end $$;
reset role;
update lunarix_private.email_2fa_codes set sent_at = now() - interval '2 minutes';
truncate issued;
set role service_role;
do $$ begin
  insert into issued values (public.issue_email_2fa_code('00000000-0000-0000-0000-000000000010')->>'code');
end $$;
reset role;
set role authenticated;
do $$ begin
  assert public.verify_email_2fa((select code from issued))->>'ok' = 'true', 'second session passes';
  assert public.second_factor_ok(), 'unlocked';
  assert public.set_email_2fa(false)->>'ok' = 'true', 'turned off';
  assert public.my_2fa_state()->>'email' = 'false', 'off';
end $$;
reset role;

-- Authenticator app (Supabase MFA): aal2 required once a factor is verified.
insert into auth.mfa_factors (user_id, status) values ('00000000-0000-0000-0000-000000000014', 'verified');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000014';
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000014","aal":"aal1","session_id":"33333333-3333-3333-3333-333333333333"}';
do $$ begin
  assert public.my_2fa_state() = '{"totp":true,"email":false,"satisfied":false}'::jsonb, 'aal1 locked';
  assert public.verify_email_2fa('000000', true)->>'error' = 'totp_enabled', 'one method at a time';
end $$;
set request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000014","aal":"aal2","session_id":"33333333-3333-3333-3333-333333333333"}';
do $$ begin
  assert public.second_factor_ok(), 'aal2 passes';
  assert public.set_username('Alex_100')->>'ok' = 'true', 'aal2 may rename';
end $$;
reset role;

-- Admin helpers: service_role only.
set role authenticated;
do $$ begin
  begin
    perform public.admin_reset_email_2fa('00000000-0000-0000-0000-000000000010');
    raise exception 'user admin reset allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
insert into lunarix_private.email_2fa (user_id, enabled) values ('00000000-0000-0000-0000-000000000010', true)
  on conflict (user_id) do update set enabled = true;
set role service_role;
do $$ begin
  assert public.admin_2fa_status('00000000-0000-0000-0000-000000000010') = '{"totp":false,"email":true}'::jsonb, 'status';
  perform public.admin_reset_email_2fa('00000000-0000-0000-0000-000000000010');
  assert public.admin_2fa_status('00000000-0000-0000-0000-000000000010')->>'email' = 'false', 'reset';
end $$;
reset role;

\ir ../apply_live_auth_2fa.sql
\ir ../apply_live_profiles.sql
do $$ begin
  assert (select prosecdef from pg_proc where oid = 'public.second_factor_ok()'::regprocedure),
    'reapplying profiles keeps the real 2FA gate';
end $$;
select 'PASS: email 2FA codes (hash, throttle, attempts, expiry, per-session), TOTP aal2 gate, gated profile/storage writes, admin helpers, idempotence' as result;
