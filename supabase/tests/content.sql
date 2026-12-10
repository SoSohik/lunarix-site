-- Disposable PostgreSQL17 fixtures ONLY. Every assertion aborts on failure.
create function pg_temp.assert(ok boolean,label text) returns void language plpgsql as $$
begin if ok is distinct from true then raise exception 'ASSERT: %',label; end if; end $$;
create function pg_temp.err(v jsonb,code text) returns boolean language sql as $$
 select v->>'error'=code
$$;
-- Capture requests in GUCs: no fixture helpers exposed to API roles.
select set_config('test.uid','00000000-0000-0000-0000-000000000001',false);
select set_config('test.other','00000000-0000-0000-0000-000000000002',false);
select set_config('test.request','{"kind":"mod","target":{"minecraft":"1.21.11","loader":"fabric"},"selection":{"project_id":"AbCd1234","version_id":"EfGh5678","file_id":"test.jar"}}',false);
select set_config('test.files',jsonb_build_array(jsonb_build_object(
 'kind','mod','project_id','AbCd1234','version_id','EfGh5678','file_id','test.jar',
 'url','https://cdn.modrinth.com/data/AbCd1234/versions/EfGh5678/test.jar',
 'sha512',repeat('a',128),'size',1024))::text,false);
select set_config('test.doc','{"schema_version":1,"name":" Test ","minecraft":"1.20.1","loader":"forge","mods":[],"resourcepacks":[]}',false);
-- Protect legacy grants as they stood before this migration.
select pg_temp.assert(not has_function_privilege('anon','public.content_sync(text,jsonb)','execute'),'anon RPC denied');
select pg_temp.assert(not has_function_privilege('authenticated','public.content_enqueue_resolved(uuid,jsonb,jsonb)','execute'),'user service RPC denied');
select pg_temp.assert(has_function_privilege('service_role','public.content_enqueue_resolved(uuid,jsonb,jsonb)','execute'),'service RPC allowed');
select pg_temp.assert(not has_schema_privilege('authenticated','lunarix_private','usage'),'private schema denied');
select pg_temp.assert(bool_and(not has_table_privilege('authenticated',c.oid,'select,insert,update,delete')
  and not has_table_privilege('anon',c.oid,'select,insert,update,delete') and c.relrowsecurity),
  'all content tables RLS and no direct rights')
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='lunarix_private' and c.relname like 'content_%' and c.relkind='r';
select pg_temp.assert(bool_and(p.proconfig=array['search_path=""']), 'fixed empty RPC search_path')
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('content_sync','content_enqueue_resolved');
set role authenticated;
select set_config('request.jwt.claim.sub','',false);
select pg_temp.assert(pg_temp.err(public.content_sync('status'),'not_authenticated'),'no UID rejected');
select set_config('request.jwt.claim.sub',current_setting('test.uid'),false);
-- auth_2fa.sql leaves verified factors; explicitly prove current 2FA policy.
reset role;
insert into auth.mfa_factors(user_id,status) values(current_setting('test.uid')::uuid,'verified');
set role authenticated;
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
select pg_temp.assert(pg_temp.err(public.content_sync('status'),'second_factor_required'),'2FA required');
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
select pg_temp.assert(public.content_sync('status')='{"enabled":false}', 'default disabled');
select pg_temp.assert(public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')='{"enabled":false,"items":[]}', 'disabled pending honest');
select pg_temp.assert(pg_temp.err(public.content_sync('authorize_enqueue'),'queue_disabled'),'disabled resolver denied');
select pg_temp.assert(public.content_sync('list_configs')->'configs'='[]','no nickname binding needed');
select set_config('test.config',public.content_sync('save_config',jsonb_build_object('document',current_setting('test.doc')::jsonb))->'config'->>'id',false);
select pg_temp.assert((public.content_sync('list_configs')->'configs'->0->>'name')='Test','stored config trimmed, other version allowed');
select pg_temp.assert(pg_temp.err(public.content_sync('save_config','{"document":null}'),'invalid_document'),'null doc denied');
select pg_temp.assert(pg_temp.err(public.content_sync('save_config',jsonb_build_object('document',current_setting('test.doc')::jsonb||'{"url":"evil"}')),'invalid_document'),'extra doc key denied');
select set_config('request.jwt.claim.sub',current_setting('test.other'),false);
select pg_temp.assert(public.content_sync('list_configs')->'configs'='[]','foreign config hidden');
select pg_temp.assert(pg_temp.err(public.content_sync('save_config',jsonb_build_object('document',current_setting('test.doc')::jsonb,'id',current_setting('test.config'))),'not_found'),'foreign config edit denied');
select pg_temp.assert(pg_temp.err(public.content_sync('delete_config',jsonb_build_object('id',current_setting('test.config'))),'not_found'),'foreign config delete denied');
reset role;
set role service_role;
select pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.request')::jsonb,current_setting('test.files')::jsonb),'queue_disabled'),'service obeys gate');
reset role;
-- The ONLY enable is on this disposable fixture. Never ship enable instructions as scripts.
update lunarix_private.content_settings set enabled=true;
set role service_role;
select set_config('test.item',public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.request')::jsonb,current_setting('test.files')::jsonb)->>'id',false);
select pg_temp.assert(current_setting('test.item') is not null,'valid resolved enqueue');
select pg_temp.assert(public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.request')::jsonb,current_setting('test.files')::jsonb)->>'id'=current_setting('test.item'),'dedup pending');
reset role;
select pg_temp.assert((select count(*)=1 from lunarix_private.content_queue),'one dedup row');
-- Table-driven service projection, URL and boundary rejection matrix.
do $$
declare r jsonb:=current_setting('test.request')::jsonb; f jsonb:=current_setting('test.files')::jsonb; bad jsonb; ans jsonb; x text;
begin
  foreach bad in array array[
    jsonb_set(f,'{0,url}','"https://evil.invalid/test.jar"'),
    jsonb_set(f,'{0,url}','"https://cdn.modrinth.com/data/AbCd1234/versions/EfGh5678/test%2Ejar"'),
    jsonb_set(f,'{0,sha512}','"abc"'),jsonb_set(f,'{0,size}','209715201'),
    jsonb_set(f,'{0,size}','0'),jsonb_set(f,'{0,size}','1.5'),
    jsonb_set(f,'{0,size}','"1024"'),jsonb_set(f,'{0,size}','null'),
    jsonb_set(f,'{0,file_id}','"../test.jar"'),jsonb_set(f,'{0,file_id}','"test.zip"'),
    jsonb_set(f,'{0,project_id}','"Bad"'),jsonb_set(f,'{0,version_id}','"XXXXXXXX"'),
    jsonb_set(f,'{0,kind}','"resourcepack"'),jsonb_set(f,'{0,kind}','null'),
    jsonb_set(f,'{0,extra}','true'),f||f,'[]'::jsonb,'null'::jsonb
  ] loop
    ans:=public.content_enqueue_resolved(current_setting('test.uid')::uuid,r,bad);
    perform pg_temp.assert(pg_temp.err(ans,'invalid_selection'),'bad resolved files rejected: '||bad::text);
  end loop;
  foreach bad in array array[
    r||'{"extra":true}',jsonb_set(r,'{selection,file_id}','"..evil.jar"'),
    jsonb_set(r,'{selection,file_id}','"test.zip"'),jsonb_set(r,'{selection,project_id}','"123"'),
    jsonb_set(r,'{selection,version_id}','12345678'),jsonb_set(r,'{selection,file_id}',to_jsonb(repeat('a',177)||'.jar'))
  ] loop
    ans:=public.content_enqueue_resolved(current_setting('test.uid')::uuid,bad,f);
    perform pg_temp.assert(ans ? 'error','bad request rejected');
  end loop;
  perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,
    jsonb_set(r,'{target,minecraft}','"1.20.1"'),f),'incompatible'),'unsupported queue target');
  perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,
    jsonb_set(r,'{target,minecraft}','"../../"'),f),'invalid_target'),'unsafe target');
  perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,
    jsonb_set(r,'{target,loader}','"unknown"'),f),'invalid_target'),'unknown loader');
  perform pg_temp.assert(lunarix_private.content_document(current_setting('test.doc')::jsonb),'valid portable doc');
  foreach bad in array array[
    'null'::jsonb,'{}'::jsonb,
    current_setting('test.doc')::jsonb||'{"mods":null}',
    current_setting('test.doc')::jsonb||'{"schema_version":"1"}',
    current_setting('test.doc')::jsonb||'{"name":"   "}',
    current_setting('test.doc')::jsonb||jsonb_build_object('name',E'test\n'),
    current_setting('test.doc')::jsonb||jsonb_build_object('mods',jsonb_build_array(r->'selection',r->'selection')),
    current_setting('test.doc')::jsonb||jsonb_build_object('loader','vanilla','mods',jsonb_build_array(r->'selection'))
  ] loop perform pg_temp.assert(not lunarix_private.content_document(bad),'invalid document rejected'); end loop;
end $$;
-- Config service projection must exactly match all and only selected pins.
select set_config('test.configrequest',jsonb_build_object('kind','config','target',current_setting('test.request')::jsonb->'target',
 'document',(current_setting('test.doc')::jsonb||jsonb_build_object('minecraft','1.21.11','loader','fabric','mods',jsonb_build_array(current_setting('test.request')::jsonb->'selection'))))::text,false);
set role service_role;
select pg_temp.assert(public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.configrequest')::jsonb,current_setting('test.files')::jsonb)->>'ok'='true','config projection accepted');
select pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.configrequest')::jsonb,'[]'),'invalid_selection'),'config omission rejected');
reset role;
-- Exact aggregate boundary, without fetching or allocating any file bytes.
do $$
declare r jsonb; pins jsonb:='[]'; files jsonb:='[]'; pin jsonb; bytes bigint;
  first_id text; second_id text; third_id text; batch jsonb;
begin
 for n in 1..11 loop
  pin:=jsonb_build_object('project_id',lpad(n::text,8,'0'),'version_id','Boundary','file_id','boundary'||n||'.jar');
  pins:=pins||jsonb_build_array(pin);
  bytes:=case when n<=10 then 209715200 else 50331648 end;
  files:=files||jsonb_build_array(pin||jsonb_build_object('kind','mod','size',bytes,'sha512',repeat('c',128),
    'url','https://cdn.modrinth.com/data/'||(pin->>'project_id')||'/versions/Boundary/'||(pin->>'file_id')));
 end loop;
 r:=jsonb_build_object('kind','config','target','{"minecraft":"1.21.11","loader":"fabric"}'::jsonb,
   'document',current_setting('test.doc')::jsonb||jsonb_build_object('minecraft','1.21.11','loader','fabric','mods',pins));
 first_id:=public.content_enqueue_resolved(current_setting('test.other')::uuid,r,files)->>'id';
 perform pg_temp.assert(first_id is not null,'2GiB aggregate accepted');
 perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.other')::uuid,r,
   jsonb_set(files,'{10,size}','50331649')),'invalid_selection'),'2GiB+1 aggregate rejected before dedup');
 r:=jsonb_set(r,'{document,name}','"Second boundary"');
 second_id:=public.content_enqueue_resolved(current_setting('test.other')::uuid,r,files)->>'id';
 perform pg_temp.assert(second_id is not null and second_id<>first_id,'second 2GiB pending item accepted');
 perform set_config('request.jwt.claim.sub',current_setting('test.other'),false);
 batch:=public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items';
 perform pg_temp.assert(jsonb_array_length(batch)=1 and batch->0->>'id'=first_id,
   'pending returns oldest prefix within 2GiB, not both 4GiB');
 perform pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',first_id,'attempt',1,'status','installed'))->>'ok'='true',
   'first batch ACK accepted');
 batch:=public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items';
 perform pg_temp.assert(jsonb_array_length(batch)=1 and batch->0->>'id'=second_id,
   'next 2GiB item becomes available after ACK without starvation');
 delete from lunarix_private.content_queue where user_id=current_setting('test.other')::uuid;
 -- Response-wide file count bound (50+14 fits; next 1 file must wait).
 pins:='[]'; files:='[]';
 for n in 1..50 loop
  pin:=jsonb_build_object('project_id',lpad(n::text,8,'0'),'version_id','Boundary','file_id','count'||n||'.jar');
  pins:=pins||jsonb_build_array(pin);
  files:=files||jsonb_build_array(pin||jsonb_build_object('kind','mod','size',1,'sha512',repeat('d',128),
    'url','https://cdn.modrinth.com/data/'||(pin->>'project_id')||'/versions/Boundary/'||(pin->>'file_id')));
 end loop;
 r:=jsonb_set(jsonb_set(r,'{document,mods}',pins),'{document,name}','"50 files"');
 first_id:=public.content_enqueue_resolved(current_setting('test.other')::uuid,r,files)->>'id';
 select jsonb_agg(value order by ordinality) into pins
   from jsonb_array_elements(pins) with ordinality where ordinality<=14;
 select jsonb_agg(value order by ordinality) into files
   from jsonb_array_elements(files) with ordinality where ordinality<=14;
 r:=jsonb_set(jsonb_set(r,'{document,mods}',pins),'{document,name}','"14 files"');
 second_id:=public.content_enqueue_resolved(current_setting('test.other')::uuid,r,files)->>'id';
 r:=jsonb_set(jsonb_set(r,'{document,mods}',jsonb_build_array(pins->0)),'{document,name}','"1 file"');
 third_id:=public.content_enqueue_resolved(current_setting('test.other')::uuid,r,jsonb_build_array(files->0))->>'id';
 perform pg_temp.assert(first_id is not null and second_id is not null and third_id is not null,'count fixtures accepted');
 batch:=public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items';
 perform pg_temp.assert(jsonb_array_length(batch)=2 and batch->0->>'id'=first_id and batch->1->>'id'=second_id,
   '64-file response prefix accepted but 65th file deferred');
 -- An empty config after the over-budget third row must not skip ahead.
 r:=jsonb_set(jsonb_set(r,'{document,mods}','[]'),'{document,name}','"Empty after overflow"');
 perform pg_temp.assert(public.content_enqueue_resolved(current_setting('test.other')::uuid,r,'[]')->>'ok'='true','empty config accepted');
 batch:=public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items';
 perform pg_temp.assert(jsonb_array_length(batch)=2,'no later item skips an over-budget older pending item');
 perform pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',first_id,'attempt',1,'status','installed'))->>'ok'='true',
   'count-bound prefix ACK accepted');
 batch:=public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items';
 perform pg_temp.assert(jsonb_array_length(batch)=3 and batch->0->>'id'=second_id and batch->1->>'id'=third_id,
   'deferred file-count items available in order after ACK');
 delete from lunarix_private.content_queue where user_id=current_setting('test.other')::uuid;
end $$;
set role authenticated;
select set_config('request.jwt.claim.sub',current_setting('test.uid'),false);
select pg_temp.assert(jsonb_array_length(public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items')=2,'pending exact target');
select pg_temp.assert(not (public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items'->0 ? 'document'),'single mod omits document');
select pg_temp.assert(public.content_sync('pending','{"minecraft":"1.20.1","loader":"forge"}')->'items'='[]','no cross-target pending');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',2,'status','installed')),'stale_request'),'stale ACK rejected');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status',null)),'stale_request'),'null ACK rejected');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status','failed','error','/private/path')),'invalid_document'),'unsafe error denied');
select set_config('request.jwt.claim.sub',current_setting('test.other'),false);
select pg_temp.assert(public.content_sync('list_queue')->'items'='[]','foreign queue hidden');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status','installed')),'stale_request'),'foreign ACK denied');
select pg_temp.assert(pg_temp.err(public.content_sync('retry',jsonb_build_object('id',current_setting('test.item'),'attempt',1)),'stale_request'),'foreign retry denied');
select set_config('request.jwt.claim.sub',current_setting('test.uid'),false);
select pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status','failed','error','hash_mismatch'))->>'ok'='true','failed ACK');
select pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status','failed','error','hash_mismatch'))->>'ok'='true','idempotent failed ACK');
select pg_temp.assert(public.content_sync('retry',jsonb_build_object('id',current_setting('test.item'),'attempt',1))->>'ok'='true','retry failed attempt');
select pg_temp.assert(pg_temp.err(public.content_sync('retry',jsonb_build_object('id',current_setting('test.item'),'attempt',1)),'stale_request'),'repeated retry rejected');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',1,'status','installed')),'stale_request'),'pre-retry ACK rejected');
select pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',2,'status','installed'))->>'ok'='true','installed ACK');
select pg_temp.assert(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',2,'status','installed'))->>'ok'='true','idempotent installed ACK');
select pg_temp.assert(pg_temp.err(public.content_sync('ack',jsonb_build_object('id',current_setting('test.item'),'attempt',2,'status','failed')),'stale_request'),'conflicting ACK denied');
select pg_temp.assert(jsonb_array_length(public.content_sync('pending','{"minecraft":"1.21.11","loader":"fabric"}')->'items')=1,'installed omitted');
reset role;
set role service_role;
select pg_temp.assert(public.content_enqueue_resolved(current_setting('test.uid')::uuid,current_setting('test.request')::jsonb,current_setting('test.files')::jsonb)->>'id'=current_setting('test.item'),'installed request dedup');
reset role;
set role authenticated;
do $$ begin
 for n in 1..10 loop perform pg_temp.assert(public.content_sync('authorize_enqueue')->>'enabled'='true','resolver allowance'); end loop;
 perform pg_temp.assert(pg_temp.err(public.content_sync('authorize_enqueue'),'rate_limited'),'resolver rate limit 10/min');
end $$;
select pg_temp.assert(public.content_sync('delete_config',jsonb_build_object('id',current_setting('test.config')))->>'ok'='true','delete own config');
reset role;
-- Service rate and UID quotas cannot be raced: every path takes the same lock.
do $$
declare r jsonb:=current_setting('test.request')::jsonb; f jsonb:=current_setting('test.files')::jsonb; ans jsonb;
begin
 delete from lunarix_private.content_rates;
 for n in 1..10 loop
   r:=jsonb_set(r,'{selection,version_id}',to_jsonb(lpad(n::text,8,'0')));
   f:=jsonb_set(f,'{0,version_id}',r->'selection'->'version_id');
   f:=jsonb_set(f,'{0,url}',to_jsonb('https://cdn.modrinth.com/data/AbCd1234/versions/'||(r->'selection'->>'version_id')||'/test.jar'));
   perform pg_temp.assert(public.content_enqueue_resolved(current_setting('test.uid')::uuid,r,f)->>'ok'='true','service allowance');
 end loop;
 r:=jsonb_set(r,'{selection,version_id}','"ZZZZZZZZ"');
 f:=jsonb_set(f,'{0,version_id}','"ZZZZZZZZ"');
 f:=jsonb_set(f,'{0,url}','"https://cdn.modrinth.com/data/AbCd1234/versions/ZZZZZZZZ/test.jar"');
 perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,r,f),'rate_limited'),'service rate limit');
 delete from lunarix_private.content_rates;
 insert into lunarix_private.content_queue(user_id,request,files,status)
 select current_setting('test.uid')::uuid,jsonb_build_object('fixture',n),'[]','installed' from generate_series(1,88) n;
 perform pg_temp.assert(pg_temp.err(public.content_enqueue_resolved(current_setting('test.uid')::uuid,r,f),'limit_reached'),'queue quota 100');
 insert into lunarix_private.content_configs(user_id,document)
 select current_setting('test.uid')::uuid,current_setting('test.doc')::jsonb from generate_series(1,50);
 perform pg_temp.assert(pg_temp.err(public.content_sync('save_config',jsonb_build_object('document',current_setting('test.doc')::jsonb)),'limit_reached'),'config quota 50');
end $$;
select 'PASS: content UID isolation, 2FA, gate, strict projections, rate/quota, ACK/retry and dedup' as proof;
