\set ON_ERROR_STOP on
insert into auth.users (id, email, raw_user_meta_data) values
 ('10000000-0000-0000-0000-000000000001', 'orbit@example.invalid', '{"username":"Orbit"}'),
 ('10000000-0000-0000-0000-000000000002', 'comet@example.invalid', '{"username":"Comet"}'),
 ('10000000-0000-0000-0000-000000000003', 'stranger@example.invalid', '{"username":"Stranger"}'),
 ('10000000-0000-0000-0000-000000000004', 'imposter@example.invalid', '{"username":"Orbit"}');
insert into lunarix_private.community_identities(user_id, nickname) values
 ('10000000-0000-0000-0000-000000000001', 'Orbit'),
 ('10000000-0000-0000-0000-000000000002', 'Comet'),
 ('10000000-0000-0000-0000-000000000003', 'Stranger');
update public.profiles set bio = 'Public fixture bio', display_name = 'Comet player'
 where user_id = '10000000-0000-0000-0000-000000000002';

set role anon;
do $$ begin
  begin
    perform public.site_social('overview');
    raise exception 'anonymous RPC allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.friend_requests;
    raise exception 'anonymous table access allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
set request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","aal":"aal1","session_id":"10000000-0000-0000-0000-000000000099"}';
do $$
declare r jsonb;
begin
  begin
    insert into lunarix_private.community_identities(user_id, nickname)
      values (auth.uid(), 'Hijacked');
    raise exception 'client can claim a nickname';
  exception when insufficient_privilege then null; end;
  begin
    select jsonb_agg(f) into r from public.friend_requests f;
    raise exception 'authenticated direct table read allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.friend_requests set status = 'accepted';
    raise exception 'authenticated direct write allowed';
  exception when insufficient_privilege then null; end;
  r := public.site_social('overview');
  assert r->>'me' = 'Orbit' and r->>'linked' = 'true', 'verified identity';
  assert jsonb_array_length(r->'requests') = 1, 'existing launcher row reused';
  assert r->'requests'->0->>'sender' = 'Orbit', 'legacy sender unchanged';
  r := public.site_social('search', 'co');
  assert jsonb_array_length(r->'players') = 1, 'public prefix search';
  assert r->'players'->0 = '{"username":"Comet","display_name":"Comet player","bio":"Public fixture bio","avatar_path":null}'::jsonb,
    'only public fields; no uid, email, hash, secret or metadata';
  assert jsonb_array_length(public.site_social('search', '%_')->'players') = 0, 'wildcards literal';
  assert public.site_social('search', 'c')->>'error' = 'invalid_query', 'bounded search';
  assert public.site_social('send', 'orbit')->>'error' = 'self_request', 'self rejected';
  assert public.site_social('send', 'Missing')->>'error' = 'not_found', 'unknown rejected';
  assert public.site_social('send', 'COMET')->>'error' = 'already_exists', 'case-insensitive duplicate rejected';
  assert public.site_social('accept', null, '1')->>'error' = 'stale_request', 'sender cannot accept';
end $$;
reset role;

-- A profile with the same metadata nickname cannot claim someone else's graph.
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000004';
do $$ begin
  assert public.site_social('overview')->>'linked' = 'false', 'metadata collision is NOT identity';
  assert public.site_social('send', 'Comet')->>'error' = 'account_unlinked', 'unlinked cannot send';
  assert public.site_social('accept', null, '1')->>'error' = 'account_unlinked', 'unlinked cannot accept';
end $$;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000003';
do $$ begin
  assert jsonb_array_length(public.site_social('overview')->'requests') = 0, 'nonfriend cannot read other pair';
  assert public.site_social('accept', null, '1')->>'error' = 'stale_request', 'third party cannot accept';
  assert public.site_social('delete', null, '1')->>'error' = 'stale_request', 'third party cannot remove';
end $$;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000002';
do $$ begin
  assert public.site_social('accept', null, '1')->>'ok' = 'true', 'receiver accepts';
  assert public.site_social('accept', null, '1')->>'error' = 'stale_request', 'repeated accept stale';
  assert public.site_social('overview')->'requests'->0->>'status' = 'accepted', 'accepted visible across clients';
  assert public.site_social('delete', null, '1')->>'ok' = 'true', 'receiver removes friendship';
  assert public.site_social('delete', null, '1')->>'error' = 'stale_request', 'repeated delete stale';
  assert public.site_social('send', 'Orbit')->>'ok' = 'true', 'reverse direction send';
  assert public.site_social('delete', null, '2')->>'ok' = 'true', 'sender can cancel';
  assert public.site_social('send', 'Orbit')->>'ok' = 'true', 'send after cancellation';
end $$;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
do $$ begin
  assert public.site_social('delete', null, '3')->>'ok' = 'true', 'receiver can decline';
  assert jsonb_array_length(public.site_social('overview')->'requests') = 0, 'decline removed both views';
end $$;
reset role;

-- Second factor is checked by the RPC, not only by the React gate.
insert into auth.mfa_factors(user_id, factor_type, status)
 values ('10000000-0000-0000-0000-000000000001', 'totp', 'verified');
set role authenticated;
set request.jwt.claim.sub = '10000000-0000-0000-0000-000000000001';
do $$ begin
  assert public.site_social('overview')->>'error' = 'second_factor_required', 'aal1 cannot read';
  assert public.site_social('send', 'Comet')->>'error' = 'second_factor_required', 'aal1 cannot write';
end $$;
set request.jwt.claims = '{"sub":"10000000-0000-0000-0000-000000000001","aal":"aal2","session_id":"10000000-0000-0000-0000-000000000099"}';
do $$ begin
  assert public.site_social('overview')->>'linked' = 'true', 'aal2 unlocks';
  assert public.site_social('send', 'Comet')->>'ok' = 'true', 'aal2 can send';
end $$;
reset role;

-- Even accidentally restoring table grants cannot reopen old permissive RLS.
grant select, insert, update, delete on public.friend_requests to anon, authenticated;
set role authenticated;
do $$ begin
  assert (select count(*) = 0 from public.friend_requests), 'restrictive policy hides every direct row';
  begin
    insert into public.friend_requests(sender, receiver, status) values ('Forged', 'Comet', 'accepted');
    raise exception 'forged direct insert allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
revoke all on public.friend_requests from anon, authenticated;
select 'PASS: existing graph, public fields only, explicit identity binding, private access, sender/receiver authority, duplicate/self/stale, cancel/decline/remove, 2FA, RLS fail closed' as proof;
