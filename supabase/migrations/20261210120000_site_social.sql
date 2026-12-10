-- REVIEW ONLY. NEVER APPLY AUTOMATICALLY.
-- Requires the existing launcher public.friend_requests table. This migration
-- deliberately closes anonymous legacy access. Ship JWT-aware launcher social
-- calls and review verified identity bindings BEFORE applying in production.
-- No accounts table, password/hash, email or auth metadata is read.
begin;
select pg_advisory_xact_lock(hashtextextended('lunarix:site-social:install:v1', 0));

-- Fail closed if the legacy contract is not present; do not invent a second
-- friends store. Existing duplicates must be reviewed, never silently removed.
do $$
begin
  if to_regclass('public.friend_requests') is null then
    raise exception 'Existing launcher friend_requests table required; review its DDL first';
  end if;
end;
$$;
create unique index if not exists friend_requests_pair_ci on public.friend_requests (
  least(lower(sender), lower(receiver)), greatest(lower(sender), lower(receiver))
);
create index if not exists friend_requests_sender_ci on public.friend_requests (lower(sender));
create index if not exists friend_requests_receiver_ci on public.friend_requests (lower(receiver));

create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;
-- Owner-populated ONLY, after proving ownership of BOTH identities.
-- A matching profile.username / auth user_metadata.username is NOT proof.
-- No client function to insert, claim, rename or relink a binding.
create table if not exists lunarix_private.community_identities (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (
    nickname = btrim(nickname) and char_length(nickname) between 1 and 64
    and nickname !~ '[[:cntrl:]]'
  ),
  verified_at timestamptz not null default now()
);
create unique index if not exists community_identities_nickname_ci
  on lunarix_private.community_identities (lower(nickname));
revoke all on lunarix_private.community_identities from public, anon, authenticated;
alter table lunarix_private.community_identities enable row level security;

-- Restrictive deny policies also protect against existing permissive policies.
-- RPC owner is the only web/launcher writer after this review-only cutover.
alter table public.friend_requests enable row level security;
revoke all on public.friend_requests from public, anon, authenticated;
drop policy if exists site_social_direct_deny on public.friend_requests;
create policy site_social_direct_deny on public.friend_requests as restrictive
  for all to anon, authenticated using (false) with check (false);

create or replace function public.site_social(
  p_action text, p_target text default null, p_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_me text;
  v_target text;
  v_row public.friend_requests%rowtype;
  v_rows jsonb;
  v_count bigint;
  v_pattern text;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_authenticated'); end if;
  if not public.second_factor_ok() then
    return jsonb_build_object('error', 'second_factor_required');
  end if;
  select nickname into v_me from lunarix_private.community_identities where user_id = v_uid;
  if v_me is null then
    if p_action = 'overview' then
      return jsonb_build_object('linked', false, 'me', null, 'requests', '[]'::jsonb, 'truncated', false);
    end if;
    return jsonb_build_object('error', 'account_unlinked');
  end if;

  if p_action = 'overview' then
    select count(*) into v_count from public.friend_requests
      where (lower(sender) = lower(v_me) or lower(receiver) = lower(v_me))
      and status in ('pending', 'accepted');
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id::text, 'sender', r.sender, 'receiver', r.receiver, 'status', r.status
    ) order by r.created_at desc, r.id::text), '[]'::jsonb) into v_rows
    from (
      select id, sender, receiver, status, created_at from public.friend_requests
      where (lower(sender) = lower(v_me) or lower(receiver) = lower(v_me))
        and status in ('pending', 'accepted')
      order by created_at desc, id::text limit 200
    ) r;
    return jsonb_build_object('linked', true, 'me', v_me, 'requests', v_rows, 'truncated', v_count > 200);
  elsif p_action = 'search' then
    if p_target is null or char_length(btrim(p_target)) not between 2 and 64 then
      return jsonb_build_object('error', 'invalid_query');
    end if;
    -- Literal prefix search: no wildcard enumeration or dynamic SQL.
    v_pattern := replace(replace(replace(lower(btrim(p_target)), E'\\', E'\\\\'), '%', E'\\%'), '_', E'\\_') || '%';
    select coalesce(jsonb_agg(jsonb_build_object(
      'username', r.nickname, 'display_name', r.display_name,
      'bio', coalesce(r.bio, ''), 'avatar_path', r.avatar_path
    ) order by lower(r.nickname)), '[]'::jsonb) into v_rows
    from (
      select i.nickname, p.display_name, p.bio, p.avatar_path
      from lunarix_private.community_identities i
      left join public.profiles p on p.user_id = i.user_id
      where i.user_id <> v_uid and lower(i.nickname) like v_pattern escape E'\\'
      order by lower(i.nickname) limit 20
    ) r;
    return jsonb_build_object('players', v_rows);
  elsif p_action = 'send' then
    if p_target is null or char_length(p_target) > 64 then
      return jsonb_build_object('error', 'not_found');
    end if;
    select nickname into v_target from lunarix_private.community_identities
      where lower(nickname) = lower(btrim(p_target));
    if v_target is null then return jsonb_build_object('error', 'not_found'); end if;
    if lower(v_target) = lower(v_me) then return jsonb_build_object('error', 'self_request'); end if;
    -- One canonical pair, including simultaneous requests from both devices.
    perform pg_advisory_xact_lock(hashtextextended(
      least(lower(v_me), lower(v_target)) || ':' || greatest(lower(v_me), lower(v_target)), 0));
    if exists(select 1 from public.friend_requests where
      least(lower(sender), lower(receiver)) = least(lower(v_me), lower(v_target))
      and greatest(lower(sender), lower(receiver)) = greatest(lower(v_me), lower(v_target))
    ) then return jsonb_build_object('error', 'already_exists'); end if;
    insert into public.friend_requests(sender, receiver, status) values (v_me, v_target, 'pending');
    return jsonb_build_object('ok', true);
  elsif p_action in ('accept', 'delete') then
    if p_id is null or char_length(p_id) > 64 then
      return jsonb_build_object('error', 'stale_request');
    end if;
    select * into v_row from public.friend_requests where id::text = p_id
      and (lower(sender) = lower(v_me) or lower(receiver) = lower(v_me)) for update;
    if not found then return jsonb_build_object('error', 'stale_request'); end if;
    if p_action = 'accept' then
      if lower(v_row.receiver) <> lower(v_me) or v_row.status <> 'pending' then
        return jsonb_build_object('error', 'stale_request');
      end if;
      update public.friend_requests set status = 'accepted' where id = v_row.id;
    else
      delete from public.friend_requests where id = v_row.id;
    end if;
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('error', 'invalid_query');
end;
$$;
revoke all on function public.site_social(text, text, text) from public, anon;
grant execute on function public.site_social(text, text, text) to authenticated;
comment on function public.site_social(text, text, text) is
  'Verified UID-bound bridge to launcher friend_requests. Requires coordinated JWT launcher cutover; review only.';
commit;
