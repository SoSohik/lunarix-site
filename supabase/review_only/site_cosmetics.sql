-- REVIEW ONLY; outside migrations and every apply_live script. Never auto-apply.
-- Requires Supabase auth.users/auth.uid and reviewed public.second_factor_ok().
-- No catalog seeds, ownership grants, nickname bindings or legacy data imports.
begin;
select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lunarix:cosmetics:install:v1', 0));
create schema if not exists lunarix_cosmetics;
revoke all on schema lunarix_cosmetics from public, anon, authenticated;
create table if not exists lunarix_cosmetics.catalog (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_.-]{0,95}$'),
  type text not null check (type in ('CAPE','WINGS','BACKPACK','PET','HAT')),
  name text not null check (char_length(name) between 1 and 96 and name !~ '[[:cntrl:]]'),
  client_index integer not null check (client_index between 0 and 255),
  catalog_version text not null check (char_length(catalog_version) between 1 and 96),
  active boolean not null default false,
  unique (id, type),
  -- At most the 256 real client slots. Version changes require reviewed remapping.
  unique (client_index)
);
create table if not exists lunarix_cosmetics.owned (
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id text not null,
  type text not null,
  primary key (user_id, item_id, type),
  foreign key (item_id, type) references lunarix_cosmetics.catalog(id, type) on delete cascade
);
create table if not exists lunarix_cosmetics.equipped (
  user_id uuid not null,
  type text not null,
  item_id text not null,
  primary key (user_id, type),
  foreign key (user_id, item_id, type) references lunarix_cosmetics.owned(user_id, item_id, type) on delete cascade
);
create table if not exists lunarix_cosmetics.revisions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision between 0 and 9007199254740990)
);
alter table lunarix_cosmetics.catalog enable row level security;
alter table lunarix_cosmetics.owned enable row level security;
alter table lunarix_cosmetics.equipped enable row level security;
alter table lunarix_cosmetics.revisions enable row level security;
revoke all on all tables in schema lunarix_cosmetics from public, anon, authenticated;

create or replace function public.site_cosmetics(
  p_action text, p_expected_uid uuid default null, p_type text default null,
  p_item_id text default null, p_revision bigint default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_revision bigint;
  v_owned jsonb;
  v_equipped jsonb;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_authenticated'); end if;
  if p_expected_uid is distinct from v_uid then return jsonb_build_object('error', 'session_changed'); end if;
  if not public.second_factor_ok() then return jsonb_build_object('error', 'second_factor_required'); end if;
  if p_action is null or p_action not in ('overview','equip','unequip') then
    return jsonb_build_object('error', 'invalid_selection');
  end if;
  -- All reads/writes for this UID are serialized; never lock/select by caller owner.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('lunarix:cosmetics:' || v_uid::text, 0));
  select revision into v_revision from lunarix_cosmetics.revisions where user_id = v_uid;
  v_revision := coalesce(v_revision, 0);
  if p_action = 'overview' then
    if p_type is not null or p_item_id is not null or p_revision is not null then
      return jsonb_build_object('error', 'invalid_selection');
    end if;
  else
    if p_type is null or p_type not in ('CAPE','WINGS','BACKPACK','PET','HAT')
      or p_revision is null or p_revision < 0 or p_revision > 9007199254740990
      or (p_action = 'unequip' and p_item_id is not null)
      or (p_action = 'equip' and (p_item_id is null or char_length(p_item_id) not between 1 and 96)) then
      return jsonb_build_object('error', 'invalid_selection');
    end if;
    if p_revision <> v_revision then return jsonb_build_object('error', 'stale_revision'); end if;
    if p_action = 'equip' then
      -- Lock ownership+catalog rows against concurrent revocation/deactivation.
      perform 1 from lunarix_cosmetics.owned o
        join lunarix_cosmetics.catalog c on c.id = o.item_id and c.type = o.type
        where o.user_id = v_uid and o.item_id = p_item_id and o.type = p_type and c.active
        for share of o, c;
      if not found then return jsonb_build_object('error', 'not_owned'); end if;
      insert into lunarix_cosmetics.equipped(user_id, type, item_id) values (v_uid, p_type, p_item_id)
        on conflict (user_id, type) do update set item_id = excluded.item_id;
    else
      delete from lunarix_cosmetics.equipped where user_id = v_uid and type = p_type;
    end if;
    v_revision := v_revision + 1;
    insert into lunarix_cosmetics.revisions(user_id, revision) values (v_uid, v_revision)
      on conflict (user_id) do update set revision = excluded.revision;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'type', c.type, 'name', c.name, 'client_index', c.client_index, 'catalog_version', c.catalog_version
  ) order by c.type, c.id), '[]'::jsonb) into v_owned
    from lunarix_cosmetics.owned o join lunarix_cosmetics.catalog c on c.id = o.item_id and c.type = o.type
    where o.user_id = v_uid and c.active;
  select coalesce(jsonb_agg(jsonb_build_object('type', e.type, 'item_id', e.item_id) order by e.type), '[]'::jsonb)
    into v_equipped from lunarix_cosmetics.equipped e
    join lunarix_cosmetics.catalog c on c.id = e.item_id and c.type = e.type
    where e.user_id = v_uid and c.active;
  return jsonb_build_object('contract_version', 1, 'revision', v_revision, 'owned', v_owned, 'equipped', v_equipped);
end;
$$;
revoke all on function public.site_cosmetics(text, uuid, text, text, bigint) from public, anon;
grant execute on function public.site_cosmetics(text, uuid, text, text, bigint) to authenticated;
commit;
