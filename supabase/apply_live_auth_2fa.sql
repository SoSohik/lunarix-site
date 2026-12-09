-- REVIEW ONLY: do not run against a live database without the owner's approval.
-- Two-factor login for Lunarix: authenticator app (native Supabase MFA TOTP)
-- OR a 6-digit code sent to the account email at each login (Lunarix tables +
-- the email-2fa Edge Function). Apply after 20261209120000_profiles.sql.
-- Re-runnable; apply_live_auth_2fa.sql is an exact copy of this file.
begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('lunarix:auth_2fa:install:v1', 0)
);
create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;

create table if not exists lunarix_private.email_2fa (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
-- Only a SHA-256 of the code is stored; one live code per user.
create table if not exists lunarix_private.email_2fa_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5),
  sent_at timestamptz not null default now()
);
-- Login sessions (JWT session_id) that passed the email code.
create table if not exists lunarix_private.email_2fa_sessions (
  session_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now()
);
alter table lunarix_private.email_2fa enable row level security;
alter table lunarix_private.email_2fa_codes enable row level security;
alter table lunarix_private.email_2fa_sessions enable row level security;
revoke all on all tables in schema lunarix_private from public, anon, authenticated;

create or replace function lunarix_private.code_hash(p_user_id uuid, p_code text)
returns text language sql immutable set search_path = '' as $$
  select pg_catalog.encode(pg_catalog.sha256(
    pg_catalog.convert_to(p_user_id::text || ':' || p_code, 'UTF8')), 'hex');
$$;

-- The gate: the session passed every second factor the user has turned on.
create or replace function public.second_factor_ok()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null
    and (
      not exists (select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status::text = 'verified')
      or coalesce(auth.jwt()->>'aal', '') = 'aal2'
    )
    and (
      not exists (select 1 from lunarix_private.email_2fa e
        where e.user_id = auth.uid() and e.enabled)
      or exists (select 1 from lunarix_private.email_2fa_sessions s
        where s.user_id = auth.uid()
          and s.session_id::text = auth.jwt()->>'session_id'
          and s.verified_at > now() - interval '30 days')
    );
$$;

create or replace function public.my_2fa_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  return jsonb_build_object(
    'totp', exists (select 1 from auth.mfa_factors f
      where f.user_id = v_user_id and f.status::text = 'verified'),
    'email', exists (select 1 from lunarix_private.email_2fa e
      where e.user_id = v_user_id and e.enabled),
    'satisfied', public.second_factor_ok()
  );
end;
$$;

-- Called ONLY by the email-2fa Edge Function (service_role): makes a code the
-- function emails. Never exposed to anon/authenticated (it returns the code).
create or replace function public.issue_email_2fa_code(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
  v_sent timestamptz;
  v_code text;
begin
  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then
    raise exception using errcode = '22023', message = 'Unknown user';
  end if;
  select c.sent_at into v_sent from lunarix_private.email_2fa_codes c
    where c.user_id = p_user_id for update;
  if v_sent is not null and v_sent > now() - interval '60 seconds' then
    return jsonb_build_object('error', 'rate_limited', 'retry_after_seconds',
      greatest(1, ceil(60 - extract(epoch from (now() - v_sent)))::integer));
  end if;
  v_code := lpad(((('x' || substr(replace(pg_catalog.gen_random_uuid()::text, '-', ''), 1, 12))
    ::bit(48)::bigint) % 1000000)::text, 6, '0');
  insert into lunarix_private.email_2fa_codes as c (user_id, code_hash, expires_at, attempts, sent_at)
    values (p_user_id, lunarix_private.code_hash(p_user_id, v_code), now() + interval '10 minutes', 0, now())
  on conflict (user_id) do update set
    code_hash = excluded.code_hash, expires_at = excluded.expires_at,
    attempts = 0, sent_at = excluded.sent_at;
  return jsonb_build_object('code', v_code, 'email', v_email);
end;
$$;

-- Check the emailed code for THIS session. p_enable turns email 2FA on
-- (proves the user reads that mailbox). Failures return, so attempts commit.
create or replace function public.verify_email_2fa(p_code text, p_enable boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_session text := auth.jwt()->>'session_id';
  v_row lunarix_private.email_2fa_codes%rowtype;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if v_session is null or v_session !~ '^[0-9a-f-]{36}$' then
    return jsonb_build_object('error', 'no_session');
  end if;
  if p_enable and exists (select 1 from auth.mfa_factors f
      where f.user_id = v_user_id and f.status::text = 'verified') then
    return jsonb_build_object('error', 'totp_enabled');
  end if;
  if not p_enable and not exists (select 1 from lunarix_private.email_2fa e
      where e.user_id = v_user_id and e.enabled) then
    return jsonb_build_object('error', 'not_enabled');
  end if;
  select * into v_row from lunarix_private.email_2fa_codes c
    where c.user_id = v_user_id for update;
  if not found then
    return jsonb_build_object('error', 'no_code');
  end if;
  if v_row.expires_at <= now() then
    delete from lunarix_private.email_2fa_codes where user_id = v_user_id;
    return jsonb_build_object('error', 'expired');
  end if;
  if v_row.attempts >= 5 then
    return jsonb_build_object('error', 'too_many_attempts');
  end if;
  if p_code is null or v_row.code_hash <> lunarix_private.code_hash(v_user_id, btrim(p_code)) then
    update lunarix_private.email_2fa_codes set attempts = attempts + 1 where user_id = v_user_id;
    return jsonb_build_object('error', 'invalid_code');
  end if;
  delete from lunarix_private.email_2fa_codes where user_id = v_user_id;
  insert into lunarix_private.email_2fa_sessions (session_id, user_id)
    values (v_session::uuid, v_user_id)
  on conflict (session_id) do update set verified_at = now()
    where lunarix_private.email_2fa_sessions.user_id = v_user_id;
  if p_enable then
    insert into lunarix_private.email_2fa (user_id, enabled) values (v_user_id, true)
    on conflict (user_id) do update set enabled = true, updated_at = now();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- Turn email 2FA off (only from a session that passed 2FA). Turning it on goes
-- through verify_email_2fa(code, true).
create or replace function public.set_email_2fa(p_enabled boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if p_enabled then
    return jsonb_build_object('error', 'use_verify');
  end if;
  if not public.second_factor_ok() then
    return jsonb_build_object('error', 'second_factor_required');
  end if;
  update lunarix_private.email_2fa set enabled = false, updated_at = now()
    where user_id = v_user_id;
  delete from lunarix_private.email_2fa_sessions where user_id = v_user_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Service-only helpers for the admin app (lunarix-admin Edge Functions).
create or replace function public.admin_2fa_status(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'totp', exists (select 1 from auth.mfa_factors f
      where f.user_id = p_user_id and f.status::text = 'verified'),
    'email', exists (select 1 from lunarix_private.email_2fa e
      where e.user_id = p_user_id and e.enabled)
  );
$$;
-- Clears all email-2FA state. TOTP factors are removed through the Auth admin
-- API (DELETE /auth/v1/admin/users/{id}/factors/{factor_id}), not here.
create or replace function public.admin_reset_email_2fa(p_user_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  delete from lunarix_private.email_2fa where user_id = p_user_id;
  delete from lunarix_private.email_2fa_codes where user_id = p_user_id;
  delete from lunarix_private.email_2fa_sessions where user_id = p_user_id;
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_2fa_status(uuid) from public, anon, authenticated;
revoke all on function public.admin_reset_email_2fa(uuid) from public, anon, authenticated;
grant execute on function public.admin_2fa_status(uuid), public.admin_reset_email_2fa(uuid) to service_role;

revoke all on function public.second_factor_ok() from public, anon;
revoke all on function public.my_2fa_state() from public, anon, authenticated;
revoke all on function public.issue_email_2fa_code(uuid) from public, anon, authenticated;
revoke all on function public.verify_email_2fa(text, boolean) from public, anon, authenticated;
revoke all on function public.set_email_2fa(boolean) from public, anon, authenticated;
grant execute on function public.second_factor_ok(), public.my_2fa_state(),
  public.verify_email_2fa(text, boolean), public.set_email_2fa(boolean) to authenticated;
grant execute on function public.issue_email_2fa_code(uuid) to service_role;
revoke all on all functions in schema lunarix_private from public, anon, authenticated;

-- Profile writes and avatar files need a session that passed 2FA.
drop policy if exists profiles_update_2fa on public.profiles;
create policy profiles_update_2fa on public.profiles as restrictive for update
  to authenticated using (public.second_factor_ok()) with check (public.second_factor_ok());
drop policy if exists lunarix_avatars_insert_2fa on storage.objects;
create policy lunarix_avatars_insert_2fa on storage.objects as restrictive for insert
  to authenticated with check (bucket_id <> 'avatars' or public.second_factor_ok());
drop policy if exists lunarix_avatars_update_2fa on storage.objects;
create policy lunarix_avatars_update_2fa on storage.objects as restrictive for update
  to authenticated using (bucket_id <> 'avatars' or public.second_factor_ok())
  with check (bucket_id <> 'avatars' or public.second_factor_ok());
drop policy if exists lunarix_avatars_delete_2fa on storage.objects;
create policy lunarix_avatars_delete_2fa on storage.objects as restrictive for delete
  to authenticated using (bucket_id <> 'avatars' or public.second_factor_ok());

notify pgrst, 'reload schema';
commit;
