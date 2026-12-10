-- REVIEW ONLY: not in migrations/, never run against production without approval.
-- New UID-owned store. No legacy cloud_configs reads/imports or privilege changes.
-- Requires reviewed profiles + second_factor_ok() contract. Does not change bans.
begin;
select pg_advisory_xact_lock(hashtextextended('lunarix:site-chat:install:v1', 0));
create schema if not exists lunarix_private;
revoke all on schema lunarix_private from public, anon, authenticated;
create table if not exists lunarix_private.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  nonce uuid not null,
  author text not null check (char_length(author) between 1 and 64),
  body text not null check (char_length(body) between 1 and 500 and body !~ '[[:cntrl:]]'),
  created_at timestamptz not null default clock_timestamp(),
  unique (user_id, nonce)
);
create index if not exists chat_messages_rate on lunarix_private.chat_messages(user_id, created_at desc);
revoke all on lunarix_private.chat_messages from public, anon, authenticated;
revoke all on sequence lunarix_private.chat_messages_id_seq from public, anon, authenticated;
alter table lunarix_private.chat_messages enable row level security;

create or replace function public.site_chat(
  p_action text, p_body text default null, p_nonce uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_author text;
  v_body text;
  v_row lunarix_private.chat_messages%rowtype;
  v_rows jsonb;
  v_now timestamptz;
begin
  if v_uid is null then return jsonb_build_object('error', 'not_authenticated'); end if;
  if not public.second_factor_ok() then return jsonb_build_object('error', 'second_factor_required'); end if;
  if p_action = 'history' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id::text, 'author', r.author, 'body', r.body, 'created_at', r.created_at
    ) order by r.id), '[]'::jsonb) into v_rows from (
      select id, author, body, created_at from lunarix_private.chat_messages order by id desc limit 100
    ) r;
    return jsonb_build_object('messages', v_rows);
  elsif p_action <> 'send' or p_action is null then
    return jsonb_build_object('error', 'invalid_message');
  end if;
  -- Canonical single-line/paragraph whitespace; controls other than LF/TAB rejected.
  -- Replace LF/TAB with spaces so the stored text has no control characters.
  v_body := btrim(replace(replace(p_body, chr(10), ' '), chr(9), ' '));
  if p_nonce is null or v_body is null or char_length(v_body) not between 1 and 500
      or v_body ~ '[[:cntrl:]]' then
    return jsonb_build_object('error', 'invalid_message');
  end if;
  -- Author is server-derived, never client metadata, email or caller-supplied name.
  select username into v_author from public.profiles where user_id = v_uid;
  if v_author is null or char_length(v_author) not between 1 and 64 then
    return jsonb_build_object('error', 'profile_required');
  end if;
  -- Serialize writes by UID across tabs/devices: retry lookup precedes rate check.
  perform pg_advisory_xact_lock(hashtextextended('lunarix:chat:' || v_uid::text, 0));
  select * into v_row from lunarix_private.chat_messages where user_id = v_uid and nonce = p_nonce;
  if found then
    if v_row.body <> v_body then return jsonb_build_object('error', 'nonce_conflict'); end if;
  else
    v_now := clock_timestamp();
    if exists(select 1 from lunarix_private.chat_messages where user_id = v_uid and created_at > v_now - interval '3 seconds')
      or (select count(*) from lunarix_private.chat_messages where user_id = v_uid and created_at > v_now - interval '1 minute') >= 20 then
      return jsonb_build_object('error', 'rate_limited', 'retry_after_seconds', 3);
    end if;
    insert into lunarix_private.chat_messages(user_id, nonce, author, body)
      values(v_uid, p_nonce, v_author, v_body) returning * into v_row;
  end if;
  return jsonb_build_object('message', jsonb_build_object(
    'id', v_row.id::text, 'author', v_row.author, 'body', v_row.body, 'created_at', v_row.created_at));
end;
$$;
revoke all on function public.site_chat(text, text, uuid) from public, anon;
grant execute on function public.site_chat(text, text, uuid) to authenticated;
comment on function public.site_chat(text, text, uuid) is
  'REVIEW ONLY. UID-owned chat, no legacy import. Approve rollout + launcher cutover separately.';
commit;
