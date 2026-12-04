begin;
\ir _helpers.psql
select no_plan();
select t.open_round(); select t.new_user(1, 'Anna');

create function t.odds(p_id text, p_start timestamptz, p_home numeric default 2) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('matchId', p_id, 'leagueId', 236, 'homeTeamId', 11, 'awayTeamId', 12,
    'startsAt', p_start, 'odds', jsonb_build_object('home', p_home, 'draw', 3, 'away', 4))) $$;
create function t.fix(p_id text, p_start timestamptz, p_status text default 'scheduled') returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('matchId', p_id, 'leagueId', 236, 'startsAt', p_start, 'status', p_status,
    'home', jsonb_build_object('id', 11, 'name', 'Slovan'), 'away', jsonb_build_object('id', 12, 'name', 'Košice'))) $$;

select apply_odds(t.odds('x', now() + interval '5 hours'));
select is((select home_name from matches where id = 'x'), null, 'unknown teams have no name yet');
select results_eq('select * from leagues_missing_names()', 'values (236)', 'the league is reported');
select apply_fixtures('hockey', t.fix('x', now() + interval '5 hours'));
select is((select home_name || '-' || away_name from matches where id = 'x'), 'Slovan-Košice', 'names are filled in');
select is_empty('select * from leagues_missing_names()', 'and the league is no longer reported');
select apply_odds(t.odds('y', now() + interval '6 hours'));
select is((select home_name || '-' || away_name from matches where id = 'y'), 'Slovan-Košice', 'known teams are named at once');

select apply_odds(t.odds('x', now() + interval '7 hours', 2.5));
select is((select odds_home from matches where id = 'x'), 2.5, 'odds are refreshed');
select is((select starts_at from matches where id = 'x'), now() + interval '7 hours', 'a new start is applied');

select void_match('y');
select apply_odds(t.odds('y', now() + interval '6 hours', 9));
select is((select status || odds_home from matches where id = 'y'), 'void2.000', 'decided matches are never touched again');

-- Due results
insert into tickets (id, client_ref, user_id, round_id, stake, total_odds, potential_payout)
  select t.uid(900), gen_random_uuid(), t.uid(1), id, 100, 2.5, 250 from rounds;
insert into ticket_selections (ticket_id, match_id, pick, odds, starts_at) select t.uid(900), id, 'home', 2.5, starts_at from matches where id = 'x';
select t.new_match('nobody', now() - interval '5 hours');
select is_empty('select * from due_matches(now(), 10)', 'a future match is not due');
select results_eq($$select id, sport, attempts from due_matches(now() + interval '10 hours', 10)$$,
  $$values ('x', 'hockey', 0)$$, 'due 3 hours after the start, only with a pending bet');
select is_empty($$select * from due_matches(now() + interval '10 hours' - interval '1 second', 10)$$, 'and not before');
select record_result_attempt('x', now() + interval '20 hours');
select is_empty($$select * from due_matches(now() + interval '19 hours', 10)$$, 'waits for the next check');
select is((select attempts from due_matches(now() + interval '20 hours', 10)), 1, 'attempts are counted');

select apply_fixtures('hockey', t.fix('x', now() + interval '7 hours', 'cancelled'));
select is((select status from tickets where id = t.uid(900)), 'refunded', 'a cancelled fixture refunds the bet');

select t.login(1);
select throws_ok(q, '42501', null, 'denied: ' || q) from unnest(array[$$select apply_odds('[]')$$, $$select apply_fixtures('hockey', '[]')$$,
  'select * from leagues_missing_names()', 'select * from due_matches(now(), 1)', $$select record_result_attempt('x', now())$$, 'select trigger_sync()']) q;
reset role;
select lives_ok('select trigger_sync()', 'the cron call does nothing until it is configured');
select is((select schedule from cron.job where jobname = 'sync'), '*/10 * * * *', 'the job is scheduled');
select * from finish();
rollback;
