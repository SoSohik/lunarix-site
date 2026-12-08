-- REVIEW ONLY: do not run against a live database without the owner's approval.
-- Self-contained and re-runnable; apply_live.sql is an exact copy of this file.
begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('lunarix:subscriptions:install:v1', 0)
);

create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;

create table if not exists public.plans (
  id text primary key check (id in ('30d', '90d', '180d', '365d', 'lifetime')),
  days integer,
  price_uah numeric(12, 2) check (price_uah is null or price_uah >= 0),
  sort integer not null default 0,
  constraint plans_duration check (
    (id = 'lifetime' and days is null)
    or (id <> 'lifetime' and days > 0 and days is not null)
  )
);

-- NULL means "not priced / not for payment checkout", never "free".
-- Do not overwrite operator-configured prices or durations on a second apply.
insert into public.plans (id, days, price_uah, sort) values
  ('30d', 30, null, 10), ('90d', 90, null, 20),
  ('180d', 180, null, 30), ('365d', 365, null, 40),
  ('lifetime', null, null, 50)
on conflict (id) do nothing;

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  plan text not null references public.plans(id),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_lifetime check (
    (plan = 'lifetime' and expires_at is null)
    or (plan <> 'lifetime' and expires_at is not null)
  )
);

create table if not exists public.subscription_keys (
  code text primary key,
  plan text not null references public.plans(id),
  created_at timestamptz not null default now(),
  redeemed_by uuid references auth.users(id) on delete set null,
  redeemed_at timestamptz,
  constraint subscription_keys_code check (
    code = upper(btrim(code)) and char_length(code) between 16 and 128
  ),
  -- redeemed_at is the consumption marker and survives deletion of a user.
  constraint subscription_keys_redemption check (
    redeemed_by is null or redeemed_at is not null
  )
);

create table if not exists lunarix_private.redeem_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null default now(),
  attempts integer not null check (attempts between 1 and 11)
);
create table if not exists lunarix_private.installation_state (
  name text primary key,
  installed_at timestamptz not null default now()
);

alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.subscription_keys enable row level security;
alter table lunarix_private.redeem_limits enable row level security;
alter table lunarix_private.installation_state enable row level security;

drop policy if exists plans_read on public.plans;
create policy plans_read on public.plans for select to anon, authenticated
  using (true);
drop policy if exists subscriptions_read_own on public.subscriptions;
create policy subscriptions_read_own on public.subscriptions for select
  to authenticated using ((select auth.uid()) = user_id);
-- Deliberately no client write policies and no subscription_keys policy.
revoke all on public.plans, public.subscriptions, public.subscription_keys
  from public, anon, authenticated;
grant select on public.plans to anon, authenticated;
grant select on public.subscriptions to authenticated;
grant all on public.plans, public.subscriptions, public.subscription_keys
  to service_role;
revoke all on all tables in schema lunarix_private
  from public, anon, authenticated;

create or replace function lunarix_private.touch_subscription()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists subscriptions_updated_at on public.subscriptions;
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function lunarix_private.touch_subscription();

create or replace function lunarix_private.subscription_json(p_user_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(
    (select jsonb_build_object(
      'active', s.expires_at is null or s.expires_at > now(),
      'plan', s.plan,
      'days_left', case when s.expires_at is null then -1
        else greatest(0, ceil(extract(epoch from (s.expires_at - now()))
          / 86400.0)::integer) end,
      'expires_at', s.expires_at
    ) from public.subscriptions s where s.user_id = p_user_id),
    jsonb_build_object(
      'active', false, 'plan', null, 'days_left', 0, 'expires_at', null
    )
  );
$$;

-- Internal helper: its caller owns the privilege boundary.
-- A user-scoped transaction lock also serializes grants when no row exists yet.
create or replace function lunarix_private.grant_subscription(
  p_user_id uuid, p_plan text
)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_days integer;
  v_existing public.subscriptions%rowtype;
  v_expires_at timestamptz;
begin
  select p.days into v_days from public.plans p where p.id = p_plan;
  if not found then
    raise exception using errcode = '22023', message = 'Unknown plan';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text, 0)
  );
  select * into v_existing from public.subscriptions
    where user_id = p_user_id for update;
  if found and v_existing.plan = 'lifetime' then
    -- Redeeming/granting a shorter plan never takes lifetime access away.
    return lunarix_private.subscription_json(p_user_id);
  end if;
  if p_plan = 'lifetime' then
    v_expires_at := null;
  else
    v_expires_at := greatest(now(), v_existing.expires_at)
      + (v_days * interval '24 hours');
  end if;
  insert into public.subscriptions (user_id, plan, expires_at)
    values (p_user_id, p_plan, v_expires_at)
  on conflict (user_id) do update set
    plan = excluded.plan, expires_at = excluded.expires_at;
  return lunarix_private.subscription_json(p_user_id);
end;
$$;

create or replace function public.my_subscription()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  return lunarix_private.subscription_json(v_user_id);
end;
$$;

create or replace function public.redeem_key(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_limit lunarix_private.redeem_limits%rowtype;
  v_key public.subscription_keys%rowtype;
  v_result jsonb;
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_user_id::text, 0)
  );
  insert into lunarix_private.redeem_limits as limits
      (user_id, window_started_at, attempts) values (v_user_id, now(), 1)
  on conflict (user_id) do update set
    window_started_at = case
      when limits.window_started_at <= now() - interval '10 minutes'
        then now() else limits.window_started_at end,
    attempts = case
      when limits.window_started_at <= now() - interval '10 minutes'
        then 1 else least(11, limits.attempts + 1) end
  returning * into v_limit;

  if v_limit.attempts > 10 then
    return lunarix_private.subscription_json(v_user_id) || jsonb_build_object(
      'error', 'rate_limited',
      'retry_after_seconds', greatest(1, ceil(extract(epoch from (
        v_limit.window_started_at + interval '10 minutes' - now()
      )))::integer)
    );
  end if;
  -- Invalid attempts return, not RAISE: exception rollback would erase the limit.
  if p_code is null or char_length(btrim(p_code)) not between 16 and 128 then
    return lunarix_private.subscription_json(v_user_id)
      || jsonb_build_object('error', 'invalid_or_used_key');
  end if;
  select * into v_key from public.subscription_keys
    where code = upper(btrim(p_code)) for update;
  if not found or v_key.redeemed_at is not null then
    return lunarix_private.subscription_json(v_user_id)
      || jsonb_build_object('error', 'invalid_or_used_key');
  end if;
  v_result := lunarix_private.grant_subscription(v_user_id, v_key.plan);
  update public.subscription_keys
    set redeemed_by = v_user_id, redeemed_at = now() where code = v_key.code;
  return v_result;
end;
$$;

create or replace function public.admin_grant(p_email text, p_plan text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid;
begin
  if p_email is null or btrim(p_email) = '' then
    raise exception using errcode = '22023', message = 'Email required';
  end if;
  begin
    select id into strict v_user_id from auth.users
      where lower(email) = lower(btrim(p_email));
  exception
    when no_data_found then
      raise exception using errcode = '22023', message = 'Auth user not found';
    when too_many_rows then
      raise exception using errcode = '22023', message = 'Ambiguous Auth email';
  end;
  return lunarix_private.grant_subscription(v_user_id, p_plan);
end;
$$;

revoke all on function public.my_subscription() from public, anon, authenticated;
revoke all on function public.redeem_key(text) from public, anon, authenticated;
revoke all on function public.admin_grant(text, text)
  from public, anon, authenticated;
grant execute on function public.my_subscription(), public.redeem_key(text)
  to authenticated;
grant execute on function public.admin_grant(text, text) to service_role;
revoke all on all functions in schema lunarix_private
  from public, anon, authenticated;

-- One-off only: reapplying the reviewed live script must NOT give new signups
-- lifetime or overwrite paid accounts. The marker and seed commit atomically.
do $$
begin
  if not exists (select 1 from lunarix_private.installation_state
      where name = 'existing_auth_users_lifetime_v1') then
    insert into public.subscriptions (user_id, plan, expires_at)
      select id, 'lifetime', null from auth.users
      on conflict (user_id) do nothing;
    insert into lunarix_private.installation_state (name)
      values ('existing_auth_users_lifetime_v1');
  end if;
end;
$$;

-- PostgREST discovers RPCs after a schema reload.
notify pgrst, 'reload schema';
commit;
