-- Disposable fixture only: exact fields used by the launcher's social.rs.
-- Not a claim about live DDL. No accounts data is fetched or copied.
create table public.friend_requests (
  id bigint generated always as identity primary key,
  sender text not null,
  receiver text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);
-- Deliberately permissive baseline to prove migration restricts old access.
alter table public.friend_requests enable row level security;
grant all on public.friend_requests to anon, authenticated;
create policy legacy_open on public.friend_requests for all to anon, authenticated using (true) with check (true);
insert into public.friend_requests(sender, receiver, status) values ('Orbit', 'Comet', 'pending');
select 'BASELINE: legacy nickname-only anonymous access; no site_social RPC' as proof;
