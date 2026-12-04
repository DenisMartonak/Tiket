begin;
\ir _helpers.psql
select no_plan();
select t.open_round();
select t.new_user(1, 'Anna'); select t.new_user(2, 'Peter');
select t.new_match('a', now() + interval '1 hour'); select t.new_match('b', now() + interval '2 hours'); select t.new_match('c', now() + interval '3 hours');

create function t.bet(p_ref int, p_stake int, variadic p_matches text[]) returns uuid language sql as
$$ select place_bet(t.uid(p_ref), p_stake, (select jsonb_agg(jsonb_build_object('match_id', m, 'pick', 'home', 'odds', 2)) from unnest(p_matches) m)) $$;
create function t.balance(n int) returns bigint language sql as $$ select balance from balances where user_id = t.uid(n) $$;
create function t.ticket(p_ref int) returns uuid language sql security definer as $$ select id from tickets where client_ref = t.uid(p_ref) $$;
grant execute on all functions in schema t to authenticated;

-- Cancelling
select t.login(1);
select t.bet(101, 300, 'a', 'b');
select is(t.balance(1), 700::bigint, 'the stake is taken');
select t.login(2);
select is(cancel_ticket(t.ticket(101)), false, 'nobody can cancel somebody else''s ticket');
select is(t.balance(1), 700::bigint, 'and nothing moves');
select t.login(1);
select is(cancel_ticket(t.ticket(101)), true, 'the owner can');
select is(t.balance(1), 1000::bigint, 'and gets the whole stake back');
select is((select count(*)::int from tickets), 0, 'the ticket is gone');
select is(cancel_ticket(gen_random_uuid()), false, 'a ticket that is not there is no error, so a retry is safe');
select is(t.balance(1), 1000::bigint, 'and pays nothing');

-- Editing
select t.bet(102, 300, 'a', 'b');
select lives_ok($$select replace_ticket(t.ticket(102), t.uid(103), 900, '[{"match_id":"b","pick":"draw","odds":3},{"match_id":"c","pick":"home","odds":2}]')$$,
  'picks can be removed, added and changed, and the old stake counts towards the new one');
select is(t.balance(1), 100::bigint, 'only the new stake is taken');
select results_eq($$select match_id || ' ' || pick from ticket_selections order by 1$$, array['b draw', 'c home'], 'only the new picks are left');
select is((select potential_payout from tickets), 5400::bigint, 'the payout is worked out again');
select is(replace_ticket(gen_random_uuid(), t.uid(103), 900, '[]'), t.ticket(103), 'repeating an edit that went through returns its ticket');
select is(t.balance(1), 100::bigint, 'and takes nothing');
select throws_ok($$select replace_ticket(gen_random_uuid(), t.uid(104), 10, '[{"match_id":"b","pick":"draw","odds":3}]')$$, 'P0001', 'ticket_gone',
  'a missing ticket cannot be edited into a new one');

-- A refused edit leaves everything as it was.
select throws_ok($$select replace_ticket(t.ticket(103), t.uid(105), 1001, '[{"match_id":"b","pick":"draw","odds":3}]')$$, 'P0001', 'insufficient_points', 'too high a stake');
select throws_ok($$select replace_ticket(t.ticket(103), t.uid(105), 10, '[{"match_id":"b","pick":"draw","odds":9}]')$$, 'P0001', 'odds_changed', 'old odds');
select throws_ok($$select replace_ticket(t.ticket(103), t.uid(105), 10, '[]')$$, 'P0001', 'invalid_selection', 'no picks');
select is(t.balance(1), 100::bigint, 'the balance is unchanged');
select is((select count(*)::int from ticket_selections where ticket_id = t.ticket(103)), 2, 'and so is the ticket');
select t.login(2);
select throws_ok($$select replace_ticket(t.ticket(103), t.uid(106), 10, '[{"match_id":"b","pick":"draw","odds":3}]')$$, 'P0001', 'ticket_gone', 'nobody can edit somebody else''s ticket');

-- Once the first match starts, the ticket is final.
reset role;
update matches set starts_at = now() - interval '1 second' where id = 'b';
select t.login(1);
select throws_ok('select cancel_ticket(t.ticket(103))', 'P0001', 'ticket_locked', 'no cancelling after the first start');
select throws_ok($$select replace_ticket(t.ticket(103), t.uid(107), 10, '[{"match_id":"c","pick":"home","odds":2}]')$$, 'P0001', 'ticket_locked',
  'not even by removing the match that started');
reset role;
select settle_match('b', 1, 1);
select t.login(1);
select throws_ok('select cancel_ticket(t.ticket(103))', 'P0001', 'ticket_locked', 'nor after one pick has won');
reset role;
select settle_match('c', 0, 1);
select t.login(1);
select throws_ok('select cancel_ticket(t.ticket(103))', 'P0001', 'ticket_locked', 'nor after the ticket is settled');
select is(t.balance(1), 100::bigint, 'and nothing is paid back');

-- A called-off match does not lock the rest.
select t.bet(108, 50, 'a');
reset role;
select t.new_match('d');
select t.login(1);
select t.bet(109, 50, 'a', 'd');
reset role;
select void_match('d');
select t.login(1);
select is(cancel_ticket(t.ticket(109)), true, 'a ticket with a void pick can be cancelled while the others have not started');
select is(t.balance(1), 50::bigint, 'for its stake');

reset role;
select ok(not has_function_privilege('anon', f, 'execute'), 'anonymous users cannot call ' || f)
from unnest(array['public.cancel_ticket(uuid)', 'public.replace_ticket(uuid,uuid,bigint,jsonb)']) f;
select * from finish();
rollback;
