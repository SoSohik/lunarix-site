\set ON_ERROR_STOP on

do $$
begin
  assert (select count(*) = 2 from public.subscriptions
    where plan = 'lifetime' and expires_at is null), 'existing users lifetime';
  assert (select count(*) = 5 from public.plans), 'five configured plans';
  assert (select count(*) = 0 from public.plans where price_uah is not null),
    'no invented prices';
end $$;

-- A later signup must not receive lifetime when apply_live.sql is re-run.
insert into auth.users values
  ('00000000-0000-0000-0000-000000000003', 'new@example.invalid'),
  ('00000000-0000-0000-0000-000000000004', 'other@example.invalid');
update public.plans set price_uah = 123.45 where id = '30d';
\ir ../apply_live.sql
do $$
begin
  assert not exists (select from public.subscriptions
    where user_id = '00000000-0000-0000-0000-000000000003'), 'one-off seed';
  assert (select price_uah = 123.45 from public.plans where id = '30d'),
    'price config survives reapply';
end $$;

set role anon;
do $$
begin
  assert (select count(*) = 5 from public.plans), 'anonymous plan reads';
  begin
    perform public.my_subscription();
    raise exception 'anon RPC unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.subscriptions;
    raise exception 'anon subscriptions unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
do $$
declare r jsonb := public.my_subscription();
begin
  assert r->>'active' = 'true' and r->>'days_left' = '-1', 'lifetime RPC';
  assert (select count(*) = 1 from public.subscriptions), 'RLS own row only';
  begin
    update public.subscriptions set plan = 'lifetime';
    raise exception 'client UPDATE unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into public.subscriptions(user_id, plan) values
      ('00000000-0000-0000-0000-000000000003', 'lifetime');
    raise exception 'client INSERT unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.subscriptions;
    raise exception 'client DELETE unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform * from public.subscription_keys;
    raise exception 'client keys unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.admin_grant('new@example.invalid', 'lifetime');
    raise exception 'client admin grant unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform lunarix_private.grant_subscription(
      '00000000-0000-0000-0000-000000000003', 'lifetime');
    raise exception 'private helper unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;

set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
declare r jsonb := public.my_subscription();
begin
  assert r->>'active' = 'false' and r->>'days_left' = '0', 'missing subscription';
  assert (select count(*) = 0 from public.subscriptions), 'RLS hides others';
end $$;
reset role;

set role service_role;
do $$
declare r jsonb;
begin
  r := public.admin_grant(' NEW@example.invalid ', '30d');
  assert r->>'active' = 'true' and r->>'days_left' = '30', 'admin grant 30 days';
  r := public.admin_grant('new@example.invalid', '90d');
  assert r->>'days_left' = '120', 'grant extends active expiry';
end $$;
reset role;

begin;
update public.subscriptions set expires_at = now() + interval '25 hours'
  where user_id = '00000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert public.my_subscription()->>'days_left' = '2', 'ceil day count';
end $$;
rollback;

begin;
update public.subscriptions set expires_at = now() + interval '1 second'
  where user_id = '00000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert public.my_subscription()->>'days_left' = '1', 'sub-day displays one day';
end $$;
rollback;

begin;
update public.subscriptions set expires_at = now()
  where user_id = '00000000-0000-0000-0000-000000000003';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$ begin
  assert public.my_subscription()->>'days_left' = '0', 'exact expiry zero days';
  assert public.my_subscription()->>'active' = 'false', 'exact expiry inactive';
end $$;
rollback;

update public.subscriptions set expires_at = now() - interval '2 days'
  where user_id = '00000000-0000-0000-0000-000000000003';
insert into public.subscription_keys(code, plan) values
  ('FIXTURE-30D-000001', '30d'), ('FIXTURE-90D-000001', '90d'),
  ('FIXTURE-LIFETIME-01', 'lifetime'), ('FIXTURE-30D-000002', '30d');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
do $$
declare r jsonb;
begin
  assert public.my_subscription()->>'days_left' = '0', 'expired clamped to zero';
  r := public.redeem_key('  fixture-30d-000001  ');
  assert not r ? 'error' and r->>'days_left' = '30', 'expired extension starts now';
  r := public.redeem_key('FIXTURE-30D-000001');
  assert r->>'error' = 'invalid_or_used_key', 'cannot redeem twice';
  r := public.redeem_key('FIXTURE-90D-000001');
  assert r->>'days_left' = '120', 'redeem extends active expiry';
  r := public.redeem_key('FIXTURE-LIFETIME-01');
  assert r->>'days_left' = '-1', 'lifetime redeem';
  r := public.redeem_key('FIXTURE-30D-000002');
  assert r->>'days_left' = '-1', 'timed code does not downgrade lifetime';
end $$;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
do $$
begin
  assert public.redeem_key('FIXTURE-30D-000001')->>'error' = 'invalid_or_used_key',
    'another user cannot reuse code';
end $$;
-- This is deliberately separate SQL statements (committed failed attempts).
select public.redeem_key('INVALID-FIXTURE-01') from generate_series(1, 9);
do $$
declare r jsonb := public.redeem_key('INVALID-FIXTURE-01');
begin
  assert r->>'error' = 'rate_limited', 'durable failed-attempt limit';
  assert (r->>'retry_after_seconds')::int between 1 and 600, 'retry metadata';
end $$;
reset role;
update lunarix_private.redeem_limits
  set window_started_at = now() - interval '11 minutes'
  where user_id = '00000000-0000-0000-0000-000000000004';
set role authenticated;
do $$ begin
  assert public.redeem_key(null)->>'error' = 'invalid_or_used_key', 'window resets';
end $$;
reset role;

-- Consumed keys stay consumed after the redeemer is deleted.
delete from auth.users where id = '00000000-0000-0000-0000-000000000003';
set role authenticated;
do $$ begin
  assert public.redeem_key('FIXTURE-30D-000001')->>'error' = 'invalid_or_used_key',
    'deleted user does not recycle key';
end $$;
reset role;
select 'PASS: subscription duration, lifetime, expiry, redeem, rate limit, RLS, grants and idempotence' as result;
