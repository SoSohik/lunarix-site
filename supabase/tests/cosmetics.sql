-- Fixture grants exist ONLY in this disposable test; not the review contract.
\set ON_ERROR_STOP on
insert into auth.users(id,email,raw_user_meta_data) values
 ('c0000000-0000-0000-0000-000000000001','cape-a@example.invalid','{"username":"SameName"}'),
 ('c0000000-0000-0000-0000-000000000002','cape-b@example.invalid','{"username":"SameName"}');
insert into lunarix_cosmetics.catalog(id,type,name,client_index,catalog_version,active) values
 ('fixture-cape','CAPE','Fixture cape',0,'fixture-v1',true),
 ('fixture-wings','WINGS','Fixture wings',1,'fixture-v1',true),
 ('fixture-inactive','HAT','Inactive',2,'fixture-v1',false);
insert into lunarix_cosmetics.owned(user_id,item_id,type) values
 ('c0000000-0000-0000-0000-000000000001','fixture-cape','CAPE'),
 ('c0000000-0000-0000-0000-000000000001','fixture-inactive','HAT'),
 ('c0000000-0000-0000-0000-000000000002','fixture-wings','WINGS');

set role anon;
do $$ begin
 begin perform public.site_cosmetics('overview'); raise exception 'anon RPC allowed';
 exception when insufficient_privilege then null; end;
 begin perform * from lunarix_cosmetics.owned; raise exception 'anon table allowed';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
set role authenticated;
set request.jwt.claim.sub = '';
do $$ begin
 assert public.site_cosmetics('overview')->>'error' = 'not_authenticated', 'no UID rejected';
end $$;
set request.jwt.claim.sub = 'c0000000-0000-0000-0000-000000000001';
set request.jwt.claims = '{"aal":"aal1"}';
do $$ declare uid uuid := auth.uid(); r jsonb; begin
 begin insert into lunarix_cosmetics.owned values(uid,'fixture-wings','WINGS'); raise exception 'self-grant allowed';
 exception when insufficient_privilege then null; end;
 begin update lunarix_cosmetics.equipped set item_id='fixture-wings'; raise exception 'direct equip allowed';
 exception when insufficient_privilege then null; end;
 begin perform * from lunarix_cosmetics.catalog; raise exception 'catalog direct read allowed';
 exception when insufficient_privilege then null; end;
 begin delete from lunarix_cosmetics.revisions; raise exception 'revision reset allowed';
 exception when insufficient_privilege then null; end;
 assert public.site_cosmetics('overview')->>'error' = 'session_changed', 'expected uid required';
 assert public.site_cosmetics('overview','c0000000-0000-0000-0000-000000000002')->>'error' = 'session_changed', 'owner selector impossible';
 r := public.site_cosmetics('overview',uid);
 assert r->>'revision' = '0' and jsonb_array_length(r->'owned')=1, 'only own active catalog returned';
 assert r->'owned'->0->>'id'='fixture-cape', 'same nickname cannot share inventory';
 assert public.site_cosmetics('equip',uid,'WINGS','fixture-wings',0)->>'error'='not_owned', 'cross-account equip denied';
 assert public.site_cosmetics('equip',uid,'HAT','fixture-inactive',0)->>'error'='not_owned', 'inactive denied';
 assert public.site_cosmetics('equip',uid,'HAT','fixture-cape',0)->>'error'='not_owned', 'type mismatch denied';
 assert public.site_cosmetics('equip',uid,'CAPE','local.png',0)->>'error'='not_owned', 'local/sample not owned';
 assert public.site_cosmetics('equip',uid,'CAPE','fixture-cape',null)->>'error'='invalid_selection', 'revision required';
 assert public.site_cosmetics('buy',uid)->>'error'='invalid_selection', 'no purchase operation';
 assert public.site_cosmetics('grant',uid)->>'error'='invalid_selection', 'no grant operation';
 assert public.site_cosmetics(null,uid)->>'error'='invalid_selection', 'null action rejected';
 assert public.site_cosmetics('equip',uid,'SKIN','fixture-cape',0)->>'error'='invalid_selection', 'no skin slot';
 r := public.site_cosmetics('equip',uid,'CAPE','fixture-cape',0);
 assert r->>'revision'='1' and r->'equipped'->0->>'item_id'='fixture-cape', 'owned equip persisted';
 assert public.site_cosmetics('unequip',uid,'CAPE',null,0)->>'error'='stale_revision', 'stale second device cannot overwrite';
 assert public.site_cosmetics('equip',uid,'CAPE','fixture-cape',0)->>'error'='stale_revision', 'uncertain replay rejected';
 assert public.site_cosmetics('unequip',uid,'CAPE','fixture-cape',1)->>'error'='invalid_selection', 'unequip input sealed';
 r := public.site_cosmetics('unequip',uid,'CAPE',null,1);
 assert r->>'revision'='2' and jsonb_array_length(r->'equipped')=0, 'unequip persisted';
 perform public.site_cosmetics('equip',uid,'CAPE','fixture-cape',2);
end $$;
reset role;
-- Reapply must preserve equipment and never manufacture catalog/ownership.
\ir ../review_only/site_cosmetics.sql
do $$ begin
 assert (select count(*) from lunarix_cosmetics.catalog)=3, 'no seeds added on reapply';
 assert (select count(*) from lunarix_cosmetics.owned)=3, 'no ownership granted on reapply';
 assert (select count(*) from lunarix_cosmetics.equipped)=1, 'reapply preserves equip';
end $$;
-- AAL1 must be denied once account MFA exists.
insert into auth.mfa_factors(user_id,status) values ('c0000000-0000-0000-0000-000000000001','verified');
set role authenticated;
do $$ begin
 assert public.site_cosmetics('overview',auth.uid())->>'error'='second_factor_required', 'MFA enforced on reads';
 assert public.site_cosmetics('unequip',auth.uid(),'CAPE',null,3)->>'error'='second_factor_required', 'MFA enforced on writes';
end $$;
set request.jwt.claims = '{"aal":"aal2"}';
do $$ begin
 assert public.site_cosmetics('overview',auth.uid())->>'revision'='3', 'AAL2 allowed';
end $$;
reset role;
update lunarix_cosmetics.catalog set active=false where id='fixture-cape';
set role authenticated;
do $$ begin
 assert jsonb_array_length(public.site_cosmetics('overview',auth.uid())->'equipped')=0, 'deactivation excluded';
 assert public.site_cosmetics('equip',auth.uid(),'CAPE','fixture-cape',3)->>'error'='not_owned', 'deactivated equip denied';
end $$;
reset role;
update lunarix_cosmetics.catalog set active=true where id='fixture-cape';
delete from lunarix_cosmetics.owned where item_id='fixture-cape';
do $$ begin assert (select count(*) from lunarix_cosmetics.equipped)=0, 'revocation cascades equipment'; end $$;
set role authenticated;
do $$ begin
 assert public.site_cosmetics('equip',auth.uid(),'CAPE','fixture-cape',3)->>'error'='not_owned', 'revoked equip denied';
end $$;
set request.jwt.claim.sub = 'c0000000-0000-0000-0000-000000000002';
do $$ declare r jsonb; begin
 r := public.site_cosmetics('overview',auth.uid());
 assert r->>'revision'='0' and r->'owned'->0->>'id'='fixture-wings', 'other UID isolated';
 assert jsonb_array_length(r->'equipped')=0, 'no equipment leakage';
end $$;
reset role;
select 'PASS: owned-UID-only cosmetics, no anonymous/direct writes, MFA, CAS, revocation, reapply' as proof;
