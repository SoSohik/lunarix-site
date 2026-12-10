-- REVIEW ONLY. No deployment/apply script. Requires separate owner approval.
-- No legacy cloud_configs rights or data, nicknames, bindings, or bans touched.
begin;
select pg_advisory_xact_lock(hashtextextended('lunarix:content:install:v1', 0));
create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;
create table if not exists lunarix_private.content_settings (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into lunarix_private.content_settings(singleton) values(true) on conflict do nothing;
create table if not exists lunarix_private.content_configs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  document jsonb not null,
  updated_at timestamptz not null default clock_timestamp()
);
create index if not exists content_configs_owner on lunarix_private.content_configs(user_id);
create table if not exists lunarix_private.content_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request jsonb not null,
  files jsonb not null,
  status text not null default 'pending' check(status in ('pending','installed','failed')),
  attempt integer not null default 1 check(attempt between 1 and 100),
  error text,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists content_queue_owner on lunarix_private.content_queue(user_id,created_at);
create table if not exists lunarix_private.content_rates (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  window_start timestamptz not null,
  count integer not null,
  primary key(user_id,action)
);
alter table lunarix_private.content_settings enable row level security;
alter table lunarix_private.content_configs enable row level security;
alter table lunarix_private.content_queue enable row level security;
alter table lunarix_private.content_rates enable row level security;
revoke all on lunarix_private.content_settings,lunarix_private.content_configs,
  lunarix_private.content_queue,lunarix_private.content_rates from public,anon,authenticated,service_role;

-- All validators fail closed on missing keys, wrong JSON types and SQL NULL.
create or replace function lunarix_private.content_exact(v jsonb, keys text[])
returns boolean language sql immutable set search_path='' as $$
  select case when jsonb_typeof(v)='object'
    then coalesce(v ?& keys and v - keys = '{}'::jsonb,false) else false end
$$;
create or replace function lunarix_private.content_target(v jsonb)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(lunarix_private.content_exact(v,array['minecraft','loader'])
    and jsonb_typeof(v->'minecraft')='string'
    and length(v->>'minecraft')<=24 and v->>'minecraft' ~ '^[0-9]+\.[0-9]+(\.[0-9]+)?$'
    and jsonb_typeof(v->'loader')='string'
    and v->>'loader' in ('fabric','forge','quilt','neoforge','vanilla'),false)
$$;
create or replace function lunarix_private.content_selection(v jsonb, kind text)
returns boolean language sql immutable set search_path='' as $$
  select coalesce(lunarix_private.content_exact(v,array['project_id','version_id','file_id'])
    and jsonb_typeof(v->'project_id')='string' and v->>'project_id' ~ '^[A-Za-z0-9]{8}$'
    and jsonb_typeof(v->'version_id')='string' and v->>'version_id' ~ '^[A-Za-z0-9]{8}$'
    and jsonb_typeof(v->'file_id')='string' and length(v->>'file_id')<=180
    and v->>'file_id' ~ '^[A-Za-z0-9][A-Za-z0-9._+-]*\.(jar|zip)$'
    and position('..' in v->>'file_id')=0
    and right(v->>'file_id',4)=case when kind='mod' then '.jar' when kind='resourcepack' then '.zip' else '' end,false)
$$;
create or replace function lunarix_private.content_document(v jsonb)
returns boolean language plpgsql immutable set search_path='' as $$
declare k text; pin jsonb; seen text[];
begin
  if not lunarix_private.content_exact(v,array['schema_version','name','minecraft','loader','mods','resourcepacks'])
    or v->'schema_version' <> '1'::jsonb or jsonb_typeof(v->'name')<>'string'
    or length(btrim(v->>'name')) not between 1 and 64 or v->>'name' ~ '[[:cntrl:]]'
    or octet_length(v::text)>65536
    or not lunarix_private.content_target(jsonb_build_object('minecraft',v->'minecraft','loader',v->'loader'))
    then return false; end if;
  foreach k in array array['mods','resourcepacks'] loop
    if jsonb_typeof(v->k)<>'array' then return false; end if;
    if jsonb_array_length(v->k)>50 then return false; end if;
    seen := array[]::text[];
    for pin in select value from jsonb_array_elements(v->k) loop
      if not lunarix_private.content_selection(pin,case when k='mods' then 'mod' else 'resourcepack' end)
        or pin->>'project_id'=any(seen) then return false; end if;
      seen := array_append(seen,pin->>'project_id');
    end loop;
  end loop;
  return jsonb_array_length(v->'mods')+jsonb_array_length(v->'resourcepacks')<=64
    and (v->>'loader'<>'vanilla' or jsonb_array_length(v->'mods')=0);
end $$;
-- Caller must hold the common UID lock. Fixed-window counters bound persistent storage.
create or replace function lunarix_private.content_rate(uid uuid, act text, maximum integer)
returns boolean language plpgsql set search_path='' as $$
declare n integer;
begin
  insert into lunarix_private.content_rates values(uid,act,clock_timestamp(),1)
  on conflict(user_id,action) do update set
    count=case when content_rates.window_start<=clock_timestamp()-interval '1 minute' then 1 else content_rates.count+1 end,
    window_start=case when content_rates.window_start<=clock_timestamp()-interval '1 minute' then clock_timestamp() else content_rates.window_start end
  returning count into n;
  return n<=maximum;
end $$;

create or replace function public.content_sync(p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  uid uuid := auth.uid(); enabled boolean; rows jsonb; doc jsonb;
  cfg lunarix_private.content_configs%rowtype;
  item lunarix_private.content_queue%rowtype;
  code text;
begin
  if uid is null then return jsonb_build_object('error','not_authenticated'); end if;
  if not public.second_factor_ok() then return jsonb_build_object('error','second_factor_required'); end if;
  if jsonb_typeof(p_payload) is distinct from 'object' or octet_length(p_payload::text)>70000 then
    return jsonb_build_object('error','invalid_document'); end if;
  select s.enabled into enabled from lunarix_private.content_settings s where singleton;
  enabled := coalesce(enabled,false);
  if p_action='status' then return jsonb_build_object('enabled',enabled); end if;
  -- All mutations, rate checks, quotas and ACK/retry transitions serialize per UID.
  perform pg_advisory_xact_lock(hashtextextended('lunarix:content:uid:'||uid::text,0));
  if p_action='list_configs' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'name',document->>'name',
      'document',document,'updated_at',updated_at) order by updated_at desc,id),'[]') into rows
      from lunarix_private.content_configs where user_id=uid;
    return jsonb_build_object('configs',rows);
  elsif p_action='save_config' then
    if not (lunarix_private.content_exact(p_payload,array['document']) or
      lunarix_private.content_exact(p_payload,array['document','id'])) or
      not lunarix_private.content_document(p_payload->'document') then
      return jsonb_build_object('error','invalid_document'); end if;
    if p_payload ? 'id' then
      select * into cfg from lunarix_private.content_configs where user_id=uid and id::text=p_payload->>'id';
      if not found then return jsonb_build_object('error','not_found'); end if;
    end if;
    if not lunarix_private.content_rate(uid,'save',30) then return jsonb_build_object('error','rate_limited'); end if;
    if cfg.id is null and (select count(*) from lunarix_private.content_configs where user_id=uid)>=50 then
      return jsonb_build_object('error','limit_reached'); end if;
    doc:=jsonb_set(p_payload->'document','{name}',to_jsonb(btrim(p_payload->'document'->>'name')));
    insert into lunarix_private.content_configs(id,user_id,document) values(coalesce(cfg.id,gen_random_uuid()),uid,doc)
      on conflict(id) do update set document=excluded.document,updated_at=clock_timestamp() returning * into cfg;
    return jsonb_build_object('config',jsonb_build_object('id',cfg.id,'name',cfg.document->>'name',
      'document',cfg.document,'updated_at',cfg.updated_at));
  elsif p_action='delete_config' then
    delete from lunarix_private.content_configs where user_id=uid and id::text=p_payload->>'id';
    if not found then return jsonb_build_object('error','not_found'); end if;
    return jsonb_build_object('ok',true);
  elsif p_action='pending' then
    if not lunarix_private.content_target(p_payload) then return jsonb_build_object('error','invalid_target'); end if;
    if not enabled then return jsonb_build_object('enabled',false,'items','[]'::jsonb); end if;
    select coalesce(jsonb_agg((jsonb_build_object('id',q.id,'kind',q.request->'kind','target',q.request->'target',
      'files',q.files,'attempt',q.attempt) || case when q.request->>'kind'='config' then
      jsonb_build_object('document',q.request->'document') else '{}'::jsonb end) order by q.created_at,q.id),'[]') into rows
      from (
        select queued.*,sum((select coalesce(sum((entry.value->>'size')::bigint),0)
          from jsonb_array_elements(queued.files) as entry(value))) over (
            order by queued.created_at,queued.id rows unbounded preceding) as batch_bytes,
          sum(jsonb_array_length(queued.files)) over (
            order by queued.created_at,queued.id rows unbounded preceding) as batch_files
        from lunarix_private.content_queue queued where queued.user_id=uid and queued.status='pending'
          and queued.request->'target'=p_payload order by queued.created_at,queued.id limit 20
      ) q where q.batch_bytes<=2147483648 and q.batch_files<=64;
    return jsonb_build_object('enabled',true,'items',rows);
  elsif p_action='ack' then
    -- ACK remains available when queue is disabled, to finish already staged installs.
    if not (lunarix_private.content_exact(p_payload,array['id','attempt','status']) or
      lunarix_private.content_exact(p_payload,array['id','attempt','status','error']))
      or jsonb_typeof(p_payload->'attempt') is distinct from 'number'
      or (p_payload->>'attempt') !~ '^[1-9][0-9]{0,2}$'
      or jsonb_typeof(p_payload->'status') is distinct from 'string'
      or p_payload->>'status' not in ('installed','failed') then
      return jsonb_build_object('error','stale_request'); end if;
    code:=p_payload->>'error';
    if p_payload ? 'error' and (jsonb_typeof(p_payload->'error')<>'string' or
      code !~ '^[a-z][a-z0-9_]{0,63}$' or p_payload->>'status'<>'failed') then
      return jsonb_build_object('error','invalid_document'); end if;
    select * into item from lunarix_private.content_queue where user_id=uid and id::text=p_payload->>'id';
    if not found or item.attempt<>(p_payload->>'attempt')::integer then return jsonb_build_object('error','stale_request'); end if;
    if item.status=p_payload->>'status' then return jsonb_build_object('ok',true); end if;
    if item.status<>'pending' then return jsonb_build_object('error','stale_request'); end if;
    update lunarix_private.content_queue set status=p_payload->>'status',error=code where id=item.id;
    return jsonb_build_object('ok',true);
  end if;
  if not enabled then return jsonb_build_object('error','queue_disabled'); end if;
  if p_action='authorize_enqueue' then
    if not lunarix_private.content_rate(uid,'resolve',10) then return jsonb_build_object('error','rate_limited'); end if;
    return jsonb_build_object('enabled',true);
  elsif p_action='list_queue' then
    select coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',request->'kind','target',request->'target',
      'status',status,'attempt',attempt,'error',error) order by created_at desc,id),'[]') into rows
      from lunarix_private.content_queue where user_id=uid;
    return jsonb_build_object('items',rows);
  elsif p_action='retry' then
    if not lunarix_private.content_exact(p_payload,array['id','attempt'])
      or jsonb_typeof(p_payload->'attempt') is distinct from 'number'
      or (p_payload->>'attempt') !~ '^[1-9][0-9]{0,2}$' then return jsonb_build_object('error','stale_request'); end if;
    select * into item from lunarix_private.content_queue where user_id=uid and id::text=p_payload->>'id';
    if not found or item.status<>'failed' or item.attempt<>(p_payload->>'attempt')::integer then
      return jsonb_build_object('error','stale_request'); end if;
    if item.attempt>=100 then return jsonb_build_object('error','limit_reached'); end if;
    if not lunarix_private.content_rate(uid,'retry',10) then return jsonb_build_object('error','rate_limited'); end if;
    update lunarix_private.content_queue set status='pending',attempt=attempt+1,error=null where id=item.id;
    return jsonb_build_object('ok',true);
  end if;
  return jsonb_build_object('error','invalid_document');
end $$;

create or replace function public.content_enqueue_resolved(p_user_id uuid,p_request jsonb,p_files jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  kind text; pin jsonb; f jsonb; expected jsonb:='[]'; actual jsonb:='[]';
  ident uuid; enabled boolean; total_size bigint:=0;
begin
  -- ACL is authoritative (current_user inside SECURITY DEFINER is its owner).
  -- This function is a trusted resolver commit, never an authenticated user RPC.
  if p_user_id is null or not exists(select 1 from auth.users where id=p_user_id) then
    return jsonb_build_object('error','not_authenticated'); end if;
  if octet_length(p_request::text)>70000 or octet_length(p_files::text)>100000
    or jsonb_typeof(p_request) is distinct from 'object' then return jsonb_build_object('error','invalid_document'); end if;
  kind:=p_request->>'kind';
  if not lunarix_private.content_target(p_request->'target') then return jsonb_build_object('error','invalid_target'); end if;
  if p_request->'target'<>'{"minecraft":"1.21.11","loader":"fabric"}'::jsonb then
    return jsonb_build_object('error','incompatible'); end if;
  if kind='config' then
    if not lunarix_private.content_exact(p_request,array['kind','target','document']) or
      not lunarix_private.content_document(p_request->'document') then return jsonb_build_object('error','invalid_document'); end if;
    if p_request->'document'->'minecraft'<>p_request->'target'->'minecraft' or
      p_request->'document'->'loader'<>p_request->'target'->'loader' then return jsonb_build_object('error','invalid_target'); end if;
    for pin in select value from jsonb_array_elements(p_request->'document'->'mods') loop
      expected:=expected||jsonb_build_array(pin||'{"kind":"mod"}'::jsonb);
    end loop;
    for pin in select value from jsonb_array_elements(p_request->'document'->'resourcepacks') loop
      expected:=expected||jsonb_build_array(pin||'{"kind":"resourcepack"}'::jsonb);
    end loop;
  elsif kind in ('mod','resourcepack') then
    if not lunarix_private.content_exact(p_request,array['kind','target','selection']) or
      not lunarix_private.content_selection(p_request->'selection',kind) then return jsonb_build_object('error','invalid_selection'); end if;
    expected:=jsonb_build_array(p_request->'selection'||jsonb_build_object('kind',kind));
  else return jsonb_build_object('error','invalid_document');
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' then return jsonb_build_object('error','invalid_selection'); end if;
  if jsonb_array_length(p_files)>64 or jsonb_array_length(p_files)<>jsonb_array_length(expected) then
    return jsonb_build_object('error','invalid_selection'); end if;
  for f in select value from jsonb_array_elements(p_files) loop
    if not lunarix_private.content_exact(f,array['kind','project_id','version_id','file_id','url','sha512','size'])
      or f->>'kind' not in ('mod','resourcepack')
      or not lunarix_private.content_selection(f-array['kind','url','sha512','size'],f->>'kind')
      or jsonb_typeof(f->'sha512')<>'string' or f->>'sha512' !~ '^[0-9A-Fa-f]{128}$'
      or jsonb_typeof(f->'size')<>'number' or (f->>'size') !~ '^[1-9][0-9]{0,8}$'
      or jsonb_typeof(f->'url')<>'string'
      or f->>'url'<>'https://cdn.modrinth.com/data/'||(f->>'project_id')||'/versions/'||(f->>'version_id')||'/'||(f->>'file_id')
      then return jsonb_build_object('error','invalid_selection'); end if;
    if (f->>'size')::bigint>209715200 then return jsonb_build_object('error','invalid_selection'); end if;
    total_size:=total_size+(f->>'size')::bigint;
    if total_size>2147483648 then return jsonb_build_object('error','invalid_selection'); end if;
    actual:=actual||jsonb_build_array(f-array['url','sha512','size']);
  end loop;
  if (select jsonb_agg(value order by value::text) from jsonb_array_elements(actual)) is distinct from
     (select jsonb_agg(value order by value::text) from jsonb_array_elements(expected)) then
    return jsonb_build_object('error','invalid_selection'); end if;
  -- Prevent two selections staging the same case-insensitive destination.
  if exists(select 1 from jsonb_array_elements(p_files) as entries(value)
    group by entries.value->>'kind',lower(entries.value->>'file_id') having count(*)>1) then
    return jsonb_build_object('error','invalid_selection'); end if;
  perform pg_advisory_xact_lock(hashtextextended('lunarix:content:uid:'||p_user_id::text,0));
  select s.enabled into enabled from lunarix_private.content_settings s where singleton;
  if enabled is distinct from true then return jsonb_build_object('error','queue_disabled'); end if;
  select id into ident from lunarix_private.content_queue
    where user_id=p_user_id and request=p_request and status in ('pending','installed') order by created_at,id limit 1;
  if found then return jsonb_build_object('ok',true,'id',ident); end if;
  if not lunarix_private.content_rate(p_user_id,'enqueue',10) then return jsonb_build_object('error','rate_limited'); end if;
  if (select count(*) from lunarix_private.content_queue where user_id=p_user_id)>=100 then
    return jsonb_build_object('error','limit_reached'); end if;
  insert into lunarix_private.content_queue(user_id,request,files) values(p_user_id,p_request,p_files) returning id into ident;
  return jsonb_build_object('ok',true,'id',ident);
end $$;
revoke all on function lunarix_private.content_exact(jsonb,text[]),
  lunarix_private.content_target(jsonb),lunarix_private.content_selection(jsonb,text),
  lunarix_private.content_document(jsonb),lunarix_private.content_rate(uuid,text,integer) from public,anon,authenticated,service_role;
revoke all on function public.content_sync(text,jsonb) from public,anon,service_role;
grant execute on function public.content_sync(text,jsonb) to authenticated;
revoke all on function public.content_enqueue_resolved(uuid,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.content_enqueue_resolved(uuid,jsonb,jsonb) to service_role;
comment on function public.content_enqueue_resolved(uuid,jsonb,jsonb) is
 'REVIEW ONLY: trusted resolver must authenticate JWT and call content_sync authorize_enqueue with it before fetching. No client supplied UID/files.';
commit;
