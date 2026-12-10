-- Disposable fixtures only, run after the existing suite.
begin;
insert into auth.users(id, email) values
 ('cccccccc-0000-0000-0000-000000000001', 'chat-a@example.invalid'),
 ('cccccccc-0000-0000-0000-000000000002', 'chat-b@example.invalid');
insert into public.profiles(user_id, username) values
 ('cccccccc-0000-0000-0000-000000000001', 'ChatAlice'),
 ('cccccccc-0000-0000-0000-000000000002', 'ChatBob')
on conflict(user_id) do update set username = excluded.username;
do $$ begin
  if has_function_privilege('anon', 'public.site_chat(text,text,uuid)', 'execute') then raise exception 'anon execute'; end if;
  if has_table_privilege('authenticated', 'lunarix_private.chat_messages', 'select,insert,update,delete') then raise exception 'direct access'; end if;
  if has_schema_privilege('authenticated', 'lunarix_private', 'usage') then raise exception 'schema access'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000001","aal":"aal1"}', true);
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000001', true);
do $$ declare a jsonb; b jsonb; begin
  a := public.site_chat('send', '<img src=x onerror=alert(1)>', 'dddddddd-0000-0000-0000-000000000001');
  if a->'message'->>'author' is distinct from 'ChatAlice' then raise exception 'server ownership: %', a; end if;
  if a::text like '%user_id%' or a::text like '%nonce%' or a::text like '%email%' then raise exception 'private data leak'; end if;
  b := public.site_chat('send', '<img src=x onerror=alert(1)>', 'dddddddd-0000-0000-0000-000000000001');
  if a is distinct from b then raise exception 'idempotent retry'; end if;
  if public.site_chat('send', 'different', 'dddddddd-0000-0000-0000-000000000001')->>'error' is distinct from 'nonce_conflict' then raise exception 'nonce change'; end if;
  if public.site_chat('send', 'new', 'dddddddd-0000-0000-0000-000000000002')->>'error' is distinct from 'rate_limited' then raise exception 'rate'; end if;
  if public.site_chat('send', repeat('a',501), 'dddddddd-0000-0000-0000-000000000003')->>'error' is distinct from 'invalid_message' then raise exception 'oversize'; end if;
  if public.site_chat('send', chr(1), 'dddddddd-0000-0000-0000-000000000003')->>'error' is distinct from 'invalid_message' then raise exception 'control'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000002","aal":"aal1"}', true);
select set_config('request.jwt.claim.sub', 'cccccccc-0000-0000-0000-000000000002', true);
do $$ declare a jsonb; begin
  a := public.site_chat('send', 'Bob uses same nonce safely', 'dddddddd-0000-0000-0000-000000000001');
  if a->'message'->>'author' is distinct from 'ChatBob' then raise exception 'cross-user nonce'; end if;
end $$;
reset role;
-- Seed >100 messages as owner; history must stay bounded and in ascending order.
insert into lunarix_private.chat_messages(user_id, nonce, author, body)
 select 'cccccccc-0000-0000-0000-000000000001', gen_random_uuid(), 'ChatAlice', 'fixture ' || i from generate_series(1,105) i;
set local role authenticated;
do $$ declare a jsonb; begin
 a := public.site_chat('history');
 if jsonb_array_length(a->'messages') is distinct from 100 then raise exception 'history bound'; end if;
 if (a->'messages'->0->>'id')::bigint >= (a->'messages'->99->>'id')::bigint then raise exception 'history order'; end if;
end $$;
reset role;
insert into auth.mfa_factors(user_id, status) values ('cccccccc-0000-0000-0000-000000000002', 'verified');
set local role authenticated;
do $$ begin
 if public.site_chat('history')->>'error' is distinct from 'second_factor_required' then raise exception 'MFA history'; end if;
 if public.site_chat('send', 'locked', gen_random_uuid())->>'error' is distinct from 'second_factor_required' then raise exception 'MFA send'; end if;
end $$;
select set_config('request.jwt.claims', '{"sub":"cccccccc-0000-0000-0000-000000000002","aal":"aal2"}', true);
do $$ begin
 if public.site_chat('history')->'messages' is null then raise exception 'MFA unlocked'; end if;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{}', true);
set local role authenticated;
do $$ begin
 if public.site_chat('history')->>'error' is distinct from 'not_authenticated' then raise exception 'auth gate'; end if;
end $$;
reset role;
rollback;
select 'PASS: chat ownership, private UID, auth, bounded history, retry and rate assertions';
