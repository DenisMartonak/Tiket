begin;
\ir _helpers.psql
select no_plan();

-- Round calendar
update settings set value = '2026-11-30' where key = 'round_anchor';
select results_eq(
  $$select number, starts_at, ends_at from round_bounds('2026-12-04 12:00+01')$$,
  $$values (1, '2026-11-29 23:00Z'::timestamptz, '2026-12-13 23:00Z'::timestamptz)$$,
  'round 1 runs Monday midnight to Monday midnight, Bratislava time');
select is((select number from round_bounds('2026-12-13 22:59:59Z')), 1, 'last second of round 1');
select is((select number from round_bounds('2026-12-13 23:00Z')), 2, 'first instant of round 2');
select is(
  (select ends_at - starts_at from round_bounds('2027-03-28 12:00Z')), interval '14 days' - interval '1 hour',
  'the round with the spring clock change is an hour shorter');
select is(
  (select (starts_at at time zone 'Europe/Bratislava')::time::text || (ends_at at time zone 'Europe/Bratislava')::time::text
   from round_bounds('2027-03-28 12:00Z')), '00:00:0000:00:00', 'and still changes at local midnight');

-- Registration
select t.open_round();
select t.new_user(1, '  Anna ');
select t.new_user(2, null);
select t.new_user(3, repeat('x', 40));
select is((select name from profiles where id = t.uid(1)), 'Anna', 'name is trimmed');
select is((select name from profiles where id = t.uid(2)), 'Player', 'missing name gets a default');
select is((select char_length(name) from profiles where id = t.uid(3)), 30, 'long name is cut to 30');
select is((select balance from balances where user_id = t.uid(1)), 1000::bigint, 'joining mid-round gives the full 1000');

select ensure_round(); select ensure_round();
select is((select count(*)::int from rounds), 1, 'ensure_round does not duplicate the round');
select is((select count(*)::int from balances where user_id = t.uid(1)), 1, 'or the balance');
select ensure_round(now() + interval '14 days');
select is((select count(*)::int from balances b join rounds r on r.id = b.round_id
  where r.number = 2 and b.balance = 1000), 3, 'a new round gives everyone 1000');

-- Leaderboard
update profiles set total_score = 50 where id in (t.uid(1), t.uid(2));
update profiles set total_score = 10 where id = t.uid(3);
update balances set balance = 700 where user_id = t.uid(3) and round_id = (select id from rounds where number = 1);
select t.login(1);
select results_eq('select rank::int, total_score from leaderboard order by rank, name',
  $$values (1, 50::bigint), (1, 50::bigint), (3, 10::bigint)$$, 'equal scores share a rank');
select is((select round_balance from leaderboard where user_id = t.uid(3)), 700::bigint, 'shows the current round balance');

-- What a signed-in user may change
select lives_ok($$update profiles set name = 'Anka', avatar_path = t.uid(1) || '/y.jpg' where id = t.uid(1)$$, 'can edit own name and picture');
select is((select name from profiles where id = t.uid(1)), 'Anka', 'the edit is stored');
update profiles set name = 'Hacked' where id = t.uid(2);
select is((select name from profiles where id = t.uid(2)), 'Player', 'cannot edit someone else');
select throws_ok($$update profiles set total_score = 9999 where id = t.uid(1)$$, '42501', null, 'cannot edit own score');
select throws_ok($$update profiles set name = '' where id = t.uid(1)$$, '23514', null, 'empty name is rejected');
select throws_ok($$update profiles set name = repeat('x', 31) where id = t.uid(1)$$, '23514', null, '31 characters are rejected');
select throws_ok('update ' || x || ' set ' || c || ' = ' || c, '42501', null, 'cannot update ' || x)
  from (values ('balances','balance'), ('matches','odds_home'), ('rounds','ends_at'), ('tickets','status'),
    ('ticket_selections','result'), ('round_results','profit')) v(x, c);
select throws_ok($$insert into balances select t.uid(1), id, 5 from rounds$$, '42501', null, 'cannot insert balances');
select throws_ok('delete from tickets', '42501', null, 'cannot delete tickets');
select throws_ok('select ensure_round()', '42501', null, 'cannot call ensure_round');
select throws_ok('select * from settings', '42501', null, 'cannot read settings');
reset role;

-- Ticket privacy
select t.new_match('m1');
insert into tickets (id, client_ref, user_id, round_id, stake, total_odds, potential_payout, status, settled_at)
  select t.uid(100 + n), gen_random_uuid(), t.uid(2), (select id from rounds where number = 1), 10, 2, 20,
    case n when 1 then 'pending' else 'lost' end, case n when 1 then null else now() end
  from generate_series(1, 2) n;
insert into ticket_selections (ticket_id, match_id, pick, odds, starts_at)
  select id, 'm1', 'home', 2, now() from tickets;
select t.login(1);
select results_eq('select id from tickets', $$values (t.uid(102))$$, 'only settled tickets of others are visible');
select results_eq('select ticket_id from ticket_selections', $$values (t.uid(102))$$, 'same for their selections');
reset role;
select t.login(2);
select is((select count(*)::int from tickets), 2, 'own tickets are all visible');
reset role;

set local role anon;
select throws_ok('select * from ' || x, '42501', null, 'anon cannot read ' || x)
  from unnest(array['profiles','balances','matches','rounds','tickets','ticket_selections','leagues','leaderboard']) x;
reset role;

select * from finish();
rollback;
