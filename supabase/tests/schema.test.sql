begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;
select plan(17);

select has_table('public', t, t || ' exists')
from unnest(array['leagues','teams','matches','rounds','profiles','balances',
  'round_results','tickets','ticket_selections','settings']) t;

select results_eq(
  'select id from public.leagues where active order by sort',
  array[236,237,234,211,172,17,23,8,35,7],
  'exactly the ten agreed leagues, in the agreed order');

select is((select count(*)::int from public.leagues where active and sport = 'hockey'), 3, 'three hockey leagues');

select is((select value from public.settings where key = 'round_anchor'), '2026-12-07', 'round 1 starts on launch day');

select is_empty(
  $$select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$,
  'every public table has row level security');

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'a@test.local');
insert into public.profiles (id, name) values ('00000000-0000-0000-0000-0000000000a1', 'A') on conflict do nothing;
insert into public.rounds (number, starts_at, ends_at) values (900, '2030-01-01', '2030-01-15');

select throws_ok(
  $$insert into public.balances select '00000000-0000-0000-0000-0000000000a1', id, -1 from public.rounds where number = 900$$,
  '23514', null, 'a balance cannot be negative');

select throws_ok(
  $$insert into public.matches (id, league_id, home_team_id, away_team_id, starts_at, odds_home)
    values ('bad', 234, 1, 2, now(), 1.0)$$,
  '23514', null, 'odds must be above 1');

select throws_ok(
  $$insert into public.matches (id, league_id, home_team_id, away_team_id, starts_at, status)
    values ('bad2', 234, 1, 2, now(), 'finished')$$,
  '23514', null, 'a finished match needs an outcome');

select * from finish();
rollback;
