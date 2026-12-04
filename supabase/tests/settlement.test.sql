begin;
\ir _helpers.psql
select no_plan();

-- Places a bet as user n on 'match:pick' items at the current odds.
create function t.bet(n int, p_stake int, variadic p text[]) returns uuid language plpgsql as $$
declare v uuid;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', t.uid(n))::text, true);
  select public.place_bet(gen_random_uuid(), p_stake, jsonb_agg(jsonb_build_object('match_id', m.id, 'pick', split_part(x, ':', 2),
    'odds', case split_part(x, ':', 2) when 'home' then odds_home when 'draw' then odds_draw else odds_away end))) into v
  from unnest(p) x join public.matches m on m.id = split_part(x, ':', 1);
  return v;
end $$;
create function t.ticket(p uuid) returns text language sql as $$ select status || ' ' || payout from public.tickets where id = p $$;
create function t.bal(n int, r int default 1) returns bigint language sql as
$$ select balance from public.balances b join public.rounds x on x.id = b.round_id where user_id = t.uid(n) and x.number = r $$;
create temp table k (name text primary key, id uuid);

select t.open_round();
select t.new_user(n, 'User' || n) from generate_series(1, 4) n;
select t.new_match(x, p_h => 1.87) from unnest(array['a','b','c']) x;
select t.new_match(x) from unnest(array['d','e','f','g','h','i','j','l']) x;

-- Singles
insert into k values ('win', t.bet(1, 100, 'a:home')), ('lose', t.bet(1, 100, 'a:away'));
select is(t.bal(1), 800::bigint, 'two stakes deducted');
select is(settle_match('a', 3, 1), true, 'first settlement reports true');
select is((select t.ticket(id) from k where name = 'win'), 'won 187', 'winning single pays stake times odds');
select is((select t.ticket(id) from k where name = 'lose'), 'lost 0', 'losing single pays nothing');
select is(t.bal(1), 987::bigint, 'winnings reach the balance');
select is(settle_match('a', 0, 5), false, 'second settlement reports false');
select is(void_match('a'), false, 'a finished match cannot be voided');
select is(t.bal(1), 987::bigint, 'and nothing is paid twice');
select is((select home_score || '-' || away_score || ' ' || outcome from matches where id = 'a'), '3-1 home', 'the first result stands');

-- Draw
insert into k values ('draw', t.bet(1, 10, 'b:draw'));
select settle_match('b', 2, 2);
select is((select t.ticket(id) from k where name = 'draw'), 'won 30', 'equal regulation score is a draw');

-- Accumulators
insert into k values ('acc_win', t.bet(2, 100, 'd:home', 'e:draw')), ('acc_lose', t.bet(2, 100, 'd:away', 'e:draw'));
select settle_match('d', 1, 0);
select is((select t.ticket(id) from k where name = 'acc_lose'), 'lost 0', 'lost at the first lost selection');
select is((select t.ticket(id) from k where name = 'acc_win'), 'pending 0', 'not won until all have won');
select settle_match('e', 1, 1);
select is((select t.ticket(id) from k where name = 'acc_win'), 'won 600', 'won when all have won');
select is((select string_agg(result, ',' order by match_id) from ticket_selections join k on k.id = ticket_id where name = 'acc_lose'),
  'lost,won', 'later selections of a lost ticket still get their result');

-- Voids
insert into k values ('void_one', t.bet(2, 100, 'f:home', 'g:draw')), ('void_all', t.bet(2, 100, 'g:home')),
  ('void_lost', t.bet(2, 100, 'f:away', 'g:draw'));
select is(void_match('g'), true, 'voiding reports true');
select is(settle_match('g', 1, 0), false, 'a void match cannot be settled');
select is((select t.ticket(id) from k where name = 'void_all'), 'refunded 100', 'all void returns the stake');
select settle_match('f', 1, 0);
select is((select t.ticket(id) from k where name = 'void_one'), 'won 200', 'a void selection counts as 1.00');
select is((select t.ticket(id) from k where name = 'void_lost'), 'lost 0', 'a void does not save a lost ticket');

-- Postponement
insert into k values ('moved', t.bet(3, 100, 'h:home')), ('moved48', t.bet(3, 100, 'i:home'));
select reschedule_match('h', (select starts_at + interval '48 hours 1 second' from matches where id = 'h'));
select reschedule_match('i', (select starts_at + interval '48 hours' from matches where id = 'i'));
select is((select t.ticket(id) from k where name = 'moved'), 'refunded 100', 'moved by over 48 hours is refunded');
select is((select t.ticket(id) from k where name = 'moved48'), 'pending 0', 'moved by exactly 48 hours stands');
insert into k values ('after_move', t.bet(3, 100, 'h:home'));
select settle_match('h', 1, 0); select settle_match('i', 1, 0);
select is((select t.ticket(id) from k where name = 'after_move'), 'won 200', 'a bet placed after the move stands');
select is((select t.ticket(id) from k where name = 'moved'), 'refunded 100', 'the refunded one stays refunded');
select is((select t.ticket(id) from k where name = 'moved48'), 'won 200', 'the 48 hour one is settled');
-- two small moves add up against the original start
insert into k values ('twice', t.bet(3, 100, 'j:home'));
select reschedule_match('j', starts_at + interval '30 hours') from matches where id = 'j';
select reschedule_match('j', starts_at + interval '30 hours') from matches where id = 'j';
select is((select t.ticket(id) from k where name = 'twice'), 'refunded 100', 'several small moves add up');

-- Waiting list for entering results by hand
insert into k values ('waiting', t.bet(4, 100, 'l:home'));
select is_empty('select * from matches_waiting_for_result', 'a match that has not started is not waiting');
update matches set starts_at = now() - interval '3 hours' where id = 'l';
select results_eq('select match_id, league, pending_tickets::int from matches_waiting_for_result',
  $$values ('l', 'sk_hockey', 1)$$, 'a started match with a pending ticket is waiting');

-- Closing rounds
update balances set balance = 1640 where user_id = t.uid(1);
update balances set balance = 1000 where user_id = t.uid(2);
update balances set balance = 300 where user_id = t.uid(3);
select is(close_rounds(), 0, 'an open round is not closed');
select ensure_round(now() + interval '14 days');
update rounds set starts_at = starts_at - interval '28 days', ends_at = ends_at - interval '28 days' where number = 1;
select is(close_rounds(), 0, 'a round with a pending ticket is not closed');
select settle_match('l', 1, 0);
select is(t.bal(4, 1), 1100::bigint, 'late winnings go to the old round');
select is(t.bal(4, 2), 1000::bigint, 'and leave the new balance alone');
select is(close_rounds(), 1, 'then it closes');
select is((select string_agg(total_score::text, ',' order by id) from profiles), '640,0,0,100', 'only profit above 1000 is added');
select results_eq('select final_balance, profit from round_results order by user_id',
  'values (1640::bigint, 640::bigint), (1000, 0), (300, 0), (1100, 100)', 'the history is stored');
select is(close_rounds(), 0, 'closing again does nothing');
select is((select sum(total_score)::int from profiles), 740, 'and adds nothing');

-- Access
select t.login(1);
select throws_ok(q, '42501', null, 'denied: ' || q) from unnest(array[
  $$select settle_match('c', 1, 0)$$, $$select void_match('c')$$, $$select reschedule_match('c', now())$$,
  'select close_rounds()', $$select resolve_tickets('c')$$, 'select * from matches_waiting_for_result']) q;
reset role;

select * from finish();
rollback;
