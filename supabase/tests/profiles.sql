\set ON_ERROR_STOP on

-- Backfill: valid names copied, case-insensitive duplicates go to the oldest.
do $$
begin
  assert (select username = 'Steve' from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000010'), 'oldest keeps Steve';
  assert (select username is null from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000011'), 'duplicate steve left empty';
  assert (select username is null from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000012'), 'invalid name left empty';
  assert (select username = 'Alex_99' from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000014'), 'trimmed valid name';
  assert (select count(*) = (select count(*) from auth.users) from public.profiles),
    'every auth user has a profile';
  assert (select public and file_size_limit = 1048576 and allowed_mime_types = array['image/png']
    from storage.buckets where id = 'avatars'), 'avatars bucket limits';
end $$;

-- Signup trigger: free valid name kept; taken or invalid name left empty; never fails.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000020', 'p20@example.invalid', '{"username":"Fresh"}'),
  ('00000000-0000-0000-0000-000000000021', 'p21@example.invalid', '{"username":"STEVE"}'),
  ('00000000-0000-0000-0000-000000000022', 'p22@example.invalid', '{"username":"x"}');
do $$
begin
  assert (select username = 'Fresh' from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000020'), 'signup name kept';
  assert (select username is null from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000021'), 'taken signup name empty';
  assert (select username is null from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000022'), 'invalid signup name empty';
end $$;

-- Reapply is safe and keeps data.
update public.profiles set bio = 'kept' where user_id = '00000000-0000-0000-0000-000000000020';
\ir ../apply_live_profiles.sql
do $$
begin
  assert (select bio = 'kept' and username = 'Fresh' from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000020'), 'reapply keeps profile';
end $$;

-- Anonymous: may read profiles and check names, nothing else.
set role anon;
do $$
begin
  assert (select count(*) > 0 from public.profiles), 'anon reads profiles';
  assert public.username_available('Nobody'), 'free name';
  assert not public.username_available('sTeVe'), 'taken ignoring case';
  assert not public.username_available('ab'), 'too short';
  assert not public.username_available('Ім''я'), 'latin only';
  begin
    perform public.my_profile();
    raise exception 'anon my_profile unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.email_available('p10@example.invalid');
    raise exception 'anon email_available unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform public.set_username('Hacker');
    raise exception 'anon set_username unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set bio = 'x';
    raise exception 'anon update unexpectedly allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- Signed-in user 11 (no username yet).
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
do $$
declare r jsonb; n integer;
begin
  assert not public.email_available('P10@example.invalid'), 'email used by another account';
  assert public.email_available('p11@example.invalid'), 'own email counts as free';
  assert public.email_available(' new.mail@example.invalid '), 'free email';
  assert not public.email_available('not-an-email'), 'invalid email';
  r := public.my_profile();
  assert r ? 'username' and r->>'username' is null, 'own profile, empty name';
  assert public.set_username('STEVE')->>'error' = 'username_taken', 'taken';
  assert public.set_username('no spaces')->>'error' = 'invalid_username', 'invalid';
  assert public.set_username(null)->>'error' = 'invalid_username', 'null';
  r := public.set_username(' Steve2 ');
  assert r->>'ok' = 'true' and r->>'username' = 'Steve2', 'renamed';
  assert public.username_available('steve2'), 'own name counts as free';
  assert public.set_username('Steve2')->>'ok' = 'true', 'same name again is fine';

  update public.profiles set display_name = 'Зоряний Стів', bio = E'PvP\nlover'
    where user_id = '00000000-0000-0000-0000-000000000011';
  get diagnostics n = row_count;
  assert n = 1, 'own update';
  update public.profiles set bio = 'pwned' where user_id = '00000000-0000-0000-0000-000000000010';
  get diagnostics n = row_count;
  assert n = 0, 'cannot update another profile';
  begin
    update public.profiles set username = 'Direct'
      where user_id = '00000000-0000-0000-0000-000000000011';
    raise exception 'direct username update unexpectedly allowed';
  exception when insufficient_privilege then null; end;
  begin
    update public.profiles set display_name = '  padded '
      where user_id = '00000000-0000-0000-0000-000000000011';
    raise exception 'padded display name allowed';
  exception when check_violation then null; end;
  begin
    update public.profiles set bio = repeat('a', 281)
      where user_id = '00000000-0000-0000-0000-000000000011';
    raise exception 'long bio allowed';
  exception when check_violation then null; end;
  begin
    update public.profiles set avatar_path = '00000000-0000-0000-0000-000000000010/avatar.png'
      where user_id = '00000000-0000-0000-0000-000000000011';
    raise exception 'foreign avatar path allowed';
  exception when check_violation then null; end;
  update public.profiles set avatar_path = '00000000-0000-0000-0000-000000000011/avatar.png'
    where user_id = '00000000-0000-0000-0000-000000000011';
  begin
    insert into public.profiles (user_id) values ('00000000-0000-0000-0000-000000000099');
    raise exception 'client insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    delete from public.profiles;
    raise exception 'client delete allowed';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
begin
  assert (select raw_user_meta_data->>'username' = 'Steve2' from auth.users
    where id = '00000000-0000-0000-0000-000000000011'), 'launcher metadata mirrored';
  assert (select display_name = 'Зоряний Стів' and username_changed_at is not null
    from public.profiles where user_id = '00000000-0000-0000-0000-000000000011'), 'saved';
  assert (select bio = '' from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000010'), 'other profile untouched';
end $$;

-- Storage: own avatar file only.
insert into storage.objects (bucket_id, name, owner) values
  ('avatars', '00000000-0000-0000-0000-000000000010/avatar.png', '00000000-0000-0000-0000-000000000010');
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000011';
do $$
declare n integer;
begin
  insert into storage.objects (bucket_id, name, owner) values
    ('avatars', '00000000-0000-0000-0000-000000000011/avatar.png', '00000000-0000-0000-0000-000000000011');
  update storage.objects set owner = owner
    where name = '00000000-0000-0000-0000-000000000011/avatar.png';
  get diagnostics n = row_count;
  assert n = 1, 'own avatar upsert';
  begin
    insert into storage.objects (bucket_id, name) values
      ('avatars', '00000000-0000-0000-0000-000000000010/evil.png');
    raise exception 'foreign avatar upload allowed';
  exception when insufficient_privilege then null; end;
  begin
    insert into storage.objects (bucket_id, name) values
      ('avatars', '00000000-0000-0000-0000-000000000011/other.png');
    raise exception 'other file name allowed';
  exception when insufficient_privilege then null; end;
  update storage.objects set name = name
    where name = '00000000-0000-0000-0000-000000000010/avatar.png';
  get diagnostics n = row_count;
  assert n = 0, 'cannot overwrite another avatar';
  delete from storage.objects where name = '00000000-0000-0000-0000-000000000010/avatar.png';
  get diagnostics n = row_count;
  assert n = 0, 'cannot delete another avatar';
  delete from storage.objects where name = '00000000-0000-0000-0000-000000000011/avatar.png';
  get diagnostics n = row_count;
  assert n = 1, 'can delete own avatar';
end $$;
reset role;

-- A missing row is recreated by my_profile(); deleting the user removes it.
delete from public.profiles where user_id = '00000000-0000-0000-0000-000000000013';
set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-000000000013';
do $$ begin
  assert public.my_profile()->>'bio' = '', 'row recreated';
end $$;
reset role;
delete from auth.users where id = '00000000-0000-0000-0000-000000000013';
do $$ begin
  assert not exists (select from public.profiles
    where user_id = '00000000-0000-0000-0000-000000000013'), 'cascade delete';
end $$;
select 'PASS: profiles backfill, signup trigger, unique username, own-row RLS, column grants, avatar storage policies, idempotence' as result;
