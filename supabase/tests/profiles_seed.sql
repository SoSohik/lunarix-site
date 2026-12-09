-- Accounts that exist before the profiles migration (fixture names only).
insert into auth.users (id, email, raw_user_meta_data, created_at) values
  ('00000000-0000-0000-0000-000000000010', 'p10@example.invalid', '{"username":"Steve"}', '2026-01-01'),
  ('00000000-0000-0000-0000-000000000011', 'p11@example.invalid', '{"username":"steve"}', '2026-02-01'),
  ('00000000-0000-0000-0000-000000000012', 'p12@example.invalid', '{"username":"bad name!"}', '2026-02-02'),
  ('00000000-0000-0000-0000-000000000013', 'p13@example.invalid', '{}', '2026-02-03'),
  ('00000000-0000-0000-0000-000000000014', 'p14@example.invalid', '{"username":" Alex_99 "}', '2026-02-04');
select 'BASELINE: profiles table absent' as proof
  where to_regclass('public.profiles') is null;
