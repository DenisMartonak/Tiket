begin;
\ir _helpers.psql
select no_plan();
-- Two days before round 1 starts.
update settings set value = ((now() at time zone 'Europe/Bratislava')::date + 2)::text where key = 'round_anchor';
select t.new_user(1, 'Anna'); select t.new_user(2, 'Peter');
select is((select number from rounds), 0, 'before the first round there is a practice round');
select t.new_match('p', now() + interval '1 hour');
select t.login(1);
select lives_ok($$select place_bet(gen_random_uuid(), 100, '[{"match_id":"p","pick":"home","odds":2}]')$$, 'bets work in it');
reset role;
select settle_match('p', 1, 0);
select t.new_match('q', now() + interval '1 hour');
select t.login(1);
select place_bet(gen_random_uuid(), 50, '[{"match_id":"q","pick":"home","odds":2}]');
reset role;
select is((select balance from balances where user_id = t.uid(1)), 1050::bigint, 'and are paid out');
select is(close_rounds(), 0, 'a running practice round stays open');
select is((select count(*)::int from tickets), 2, 'with its tickets');

-- The launch: the practice round is over.
select ensure_round(now() + interval '3 days');
update rounds set starts_at = starts_at - interval '20 days', ends_at = ends_at - interval '20 days' where number = 0;
select is(close_rounds(), 1, 'the practice round closes, even with an undecided ticket');
select is((select count(*)::int from tickets), 0, 'and its tickets are cleared');
select is((select sum(total_score)::int from profiles), 0, 'without adding to the score');
select is_empty('select * from round_results', 'or appearing in the history');
select is((select string_agg(balance::text, ',') from balances b join rounds r on r.id = b.round_id where number = 1), '1000,1000',
  'everyone starts round 1 with 1000');

-- Round 1 counts as usual.
update balances set balance = 1500 where user_id = t.uid(1) and round_id = (select id from rounds where number = 1);
update rounds set starts_at = starts_at - interval '30 days', ends_at = ends_at - interval '30 days' where number = 1;
select close_rounds();
select is((select total_score from profiles where id = t.uid(1)), 500::bigint, 'round 1 counts');
select * from finish();
rollback;
