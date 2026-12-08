-- Local disposable Postgres ONLY. Supabase already provides these roles/schema.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text not null unique
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'existing-one@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'existing-two@example.invalid');
select 'BASELINE: my_subscription RPC absent' as proof
  where to_regprocedure('public.my_subscription()') is null;
