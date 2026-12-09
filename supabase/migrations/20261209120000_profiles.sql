-- REVIEW ONLY: do not run against a live database without the owner's approval.
-- Public player profiles (nickname, unique username, avatar, bio) shared by the
-- site and the launcher. Self-contained and re-runnable; apply_live_profiles.sql
-- is an exact copy of this file. Needs the Supabase auth and storage schemas.
begin;
select pg_catalog.pg_advisory_xact_lock(
  pg_catalog.hashtextextended('lunarix:profiles:install:v1', 0)
);

create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;

-- One row per Auth user. username is the unique handle (same rule as signup:
-- 3-16 of A-Z a-z 0-9 _ , unique ignoring case); display_name is the free
-- nickname shown in the launcher and the game; avatar_path points into the
-- public "avatars" bucket and can only be the owner's own file.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text,
  display_name text,
  bio text not null default '',
  avatar_path text,
  username_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username is null or username ~ '^[A-Za-z0-9_]{3,16}$'
  ),
  constraint profiles_display_name check (
    display_name is null or (
      char_length(display_name) between 1 and 32
      and display_name = btrim(display_name)
      and display_name !~ '[\x01-\x1f\x7f]'
    )
  ),
  constraint profiles_bio check (
    char_length(bio) <= 280 and bio !~ '[\x01-\x09\x0b-\x1f\x7f]'
  ),
  constraint profiles_avatar_path check (
    avatar_path is null or avatar_path = user_id::text || '/avatar.png'
  )
);
create unique index if not exists profiles_username_ci
  on public.profiles (lower(username));

alter table public.profiles enable row level security;
drop policy if exists profiles_read on public.profiles;
create policy profiles_read on public.profiles for select to anon, authenticated
  using (true);
drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
-- No client insert/delete policy: rows come from the signup trigger or
-- my_profile(). username changes only through set_username().
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to anon, authenticated;
grant update (display_name, bio, avatar_path) on public.profiles to authenticated;
grant all on public.profiles to service_role;

create or replace function lunarix_private.touch_profile()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function lunarix_private.touch_profile();

create or replace function lunarix_private.valid_username(p text)
returns boolean language sql immutable set search_path = '' as $$
  select p is not null and p ~ '^[A-Za-z0-9_]{3,16}$';
$$;

create or replace function lunarix_private.profile_json(p_user_id uuid)
returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'username', p.username, 'display_name', p.display_name, 'bio', p.bio,
    'avatar_path', p.avatar_path, 'updated_at', p.updated_at
  ) from public.profiles p where p.user_id = p_user_id;
$$;

-- New signups: take the signup username when it is valid and free, else
-- leave it empty for the user to pick. Never blocks the signup itself.
create or replace function lunarix_private.create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_name text := btrim(new.raw_user_meta_data->>'username');
begin
  if not lunarix_private.valid_username(v_name) then v_name := null; end if;
  begin
    insert into public.profiles (user_id, username) values (new.id, v_name)
      on conflict (user_id) do nothing;
  exception when unique_violation then
    insert into public.profiles (user_id) values (new.id)
      on conflict (user_id) do nothing;
  end;
  return new;
end;
$$;
drop trigger if exists lunarix_create_profile on auth.users;
create trigger lunarix_create_profile after insert on auth.users
  for each row execute function lunarix_private.create_profile();

-- Two-factor gate. This placeholder (signed in = ok) exists only until
-- 20261209130000_auth_2fa.sql installs the real check; it never replaces it.
do $do$
begin
  if to_regprocedure('public.second_factor_ok()') is null then
    create function public.second_factor_ok()
    returns boolean language sql stable set search_path = '' as $f$
      select auth.uid() is not null;
    $f$;
  end if;
end;
$do$;
revoke all on function public.second_factor_ok() from public, anon;
grant execute on function public.second_factor_ok() to authenticated;

-- Signed-in user's own profile; creates an empty row if it is missing.
create or replace function public.my_profile()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  insert into public.profiles (user_id) values (v_user_id)
    on conflict (user_id) do nothing;
  return lunarix_private.profile_json(v_user_id);
end;
$$;

-- Live check for the username field. The caller's own current name counts as free.
create or replace function public.username_available(p_username text)
returns boolean language sql stable security definer set search_path = '' as $$
  select lunarix_private.valid_username(p_username) and not exists (
    select 1 from public.profiles p
    where lower(p.username) = lower(p_username)
      and p.user_id is distinct from auth.uid()
  );
$$;

-- Change the unique username. Returns {ok, username} or {error}; failures
-- return instead of raising. Also mirrors it into Auth user_metadata.username,
-- which is where the launcher reads the account nickname after a token refresh.
create or replace function public.set_username(p_username text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_name text := btrim(p_username);
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not public.second_factor_ok() then
    return jsonb_build_object('error', 'second_factor_required');
  end if;
  if not lunarix_private.valid_username(v_name) then
    return jsonb_build_object('error', 'invalid_username');
  end if;
  begin
    insert into public.profiles (user_id, username, username_changed_at)
      values (v_user_id, v_name, now())
    on conflict (user_id) do update set
      username = excluded.username,
      username_changed_at = case when public.profiles.username is distinct from excluded.username
        then now() else public.profiles.username_changed_at end;
  exception when unique_violation then
    return jsonb_build_object('error', 'username_taken');
  end;
  update auth.users
    set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
      || jsonb_build_object('username', v_name)
    where id = v_user_id;
  return jsonb_build_object('ok', true, 'username', v_name);
end;
$$;

-- Email change pre-check for the signed-in user (no anon access: no address probing
-- without an account). The caller's own address counts as free.
create or replace function public.email_available(p_email text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception using errcode = '42501', message = 'Authentication required';
  end if;
  if not public.second_factor_ok() then
    raise exception using errcode = '42501', message = 'Second factor required';
  end if;
  if p_email is null or btrim(p_email) !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    return false;
  end if;
  return not exists (
    select 1 from auth.users u
    where lower(u.email) = lower(btrim(p_email)) and u.id <> v_user_id
  );
end;
$$;

revoke all on function public.email_available(text) from public, anon, authenticated;
grant execute on function public.email_available(text) to authenticated;
revoke all on function public.my_profile() from public, anon, authenticated;
revoke all on function public.username_available(text) from public, anon, authenticated;
revoke all on function public.set_username(text) from public, anon, authenticated;
grant execute on function public.my_profile(), public.set_username(text) to authenticated;
grant execute on function public.username_available(text) to anon, authenticated;
revoke all on all functions in schema lunarix_private from public, anon, authenticated;

-- Existing accounts: copy the signup username when valid; for names that
-- collide ignoring case the oldest account keeps it, the rest pick a new one.
insert into public.profiles (user_id, username)
select r.id, case when r.rn = 1 and lunarix_private.valid_username(r.name)
    and not exists (select 1 from public.profiles p where lower(p.username) = lower(r.name))
  then r.name end
from (
  select u.id, btrim(u.raw_user_meta_data->>'username') as name,
    row_number() over (
      partition by lower(btrim(u.raw_user_meta_data->>'username'))
      order by u.created_at, u.id
    ) as rn
  from auth.users u
) r
on conflict (user_id) do nothing;

-- Avatars: public bucket, one 256x256 PNG per user at "<user id>/avatar.png".
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/png'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists lunarix_avatars_select_own on storage.objects;
create policy lunarix_avatars_select_own on storage.objects for select to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.png');
drop policy if exists lunarix_avatars_insert_own on storage.objects;
create policy lunarix_avatars_insert_own on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.png');
drop policy if exists lunarix_avatars_update_own on storage.objects;
create policy lunarix_avatars_update_own on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.png')
  with check (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.png');
drop policy if exists lunarix_avatars_delete_own on storage.objects;
create policy lunarix_avatars_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and name = (select auth.uid())::text || '/avatar.png');

notify pgrst, 'reload schema';
commit;
