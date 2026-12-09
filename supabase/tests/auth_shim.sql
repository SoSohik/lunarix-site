-- Local disposable Postgres ONLY. Supabase already provides these roles/schema.
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create table auth.users (
  id uuid primary key,
  email text not null unique,
  raw_user_meta_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;
create table auth.mfa_factors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  factor_type text not null default 'totp', status text not null default 'unverified'
);
grant usage on schema public, auth to anon, authenticated, service_role;
-- Minimal Supabase Storage shape (buckets + objects with RLS on).
create schema storage;
create table storage.buckets (
  id text primary key, name text not null, public boolean not null default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id), name text not null, owner uuid,
  unique (bucket_id, name)
);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to anon, authenticated;
grant execute on function auth.uid(), auth.jwt() to anon, authenticated, service_role;
insert into auth.users values
  ('00000000-0000-0000-0000-000000000001', 'existing-one@example.invalid'),
  ('00000000-0000-0000-0000-000000000002', 'existing-two@example.invalid');
select 'BASELINE: my_subscription RPC absent' as proof
  where to_regprocedure('public.my_subscription()') is null;
