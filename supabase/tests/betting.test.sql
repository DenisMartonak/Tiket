begin;
\ir _helpers.psql
select no_plan();

create function t.sel(variadic p text[]) returns jsonb language sql as $$
  -- 'match:pick:odds'
  select coalesce(jsonb_agg(jsonb_build_object('match_id', split_part(x, ':', 1), 'pick', split_part(x, ':', 2),
    'odds', split_part(x, ':', 3)::numeric)), '[]') from unnest(p) x $$;
grant execute on function t.sel(text[]) to authenticated;

select t.open_round();
select t.new_user(1, 'Anna');
select t.new_match('a', p_h => 1.87);
select t.new_match('b', p_d => 3.78);

select t.login(1);
select lives_ok($$select place_bet(t.uid(501), 100, t.sel('a:home:1.87', 'b:draw:3.780'))$$, 'an accumulator is accepted');
select results_eq('select stake, total_odds, potential_payout, status from tickets',
  $$values (100::bigint, 7.0686::numeric, 706::bigint, 'pending')$$, 'odds multiply and the payout rounds down');
select is((select balance from balances where user_id = t.uid(1)), 900::bigint, 'the stake is deducted');
select is((select starts_at from ticket_selections where match_id = 'a'), (select starts_at from matches where id = 'a'),
  'the start time is stored with the selection');
reset role;

-- Retrying
update matches set odds_home = 1.5, starts_at = now() - interval '1 minute' where id = 'a';
select t.login(1);
select is(place_bet(t.uid(501), 100, t.sel('a:home:1.87', 'b:draw:3.780')), (select id from tickets),
  'the same ref returns the same ticket, even after odds and start changed');
select is((select balance from balances where user_id = t.uid(1)), 900::bigint, 'and deducts only once');
reset role;

-- Refusals
select t.new_match('s' || n) from generate_series(1, 11) n;
select t.new_match('started', now());
select t.new_match('late', (select ends_at from rounds));
select t.new_match('stale'); update matches set odds_updated_at = now() - interval '37 hours' where id = 'stale';
select t.new_match('fresh'); update matches set odds_updated_at = now() - interval '35 hours' where id = 'fresh';
select t.new_match('noodds'); update matches set odds_draw = null where id = 'noodds';
select t.new_match('void'); update matches set status = 'void' where id = 'void';
select t.new_match('noname'); update matches set home_name = null where id = 'noname';
select t.new_match('h' || n, p_h => 5000) from generate_series(1, 4) n;

select t.login(1);
create temp table refused (code text, stake bigint, sel jsonb);
insert into refused values
  ('invalid_stake', 0, t.sel('s1:home:2')),
  ('invalid_stake', -5, t.sel('s1:home:2')),
  ('invalid_stake', null, t.sel('s1:home:2')),
  ('insufficient_points', 1001, t.sel('s1:home:2')),
  ('insufficient_points', 901, t.sel('s1:home:2')),
  ('invalid_selection', 10, '[]'),
  ('invalid_selection', 10, null),
  ('invalid_selection', 10, '{"match_id":"s1"}'),
  ('invalid_selection', 10, '[{"match_id":"s1","pick":"home"}]'),
  ('invalid_selection', 10, '[{"match_id":"s1","pick":"home","odds":"x"}]'),
  ('invalid_selection', 10, '[1]'),
  ('invalid_selection', 10, t.sel('s1:over:2')),
  ('too_many_selections', 10, (select t.sel(variadic array_agg('s' || n || ':home:2')) from generate_series(1, 11) n)),
  ('duplicate_match', 10, t.sel('s1:home:2', 's1:away:4')),
  ('match_unavailable', 10, t.sel('nope:home:2')),
  ('match_unavailable', 10, t.sel('stale:home:2')),
  ('match_unavailable', 10, t.sel('noodds:home:2')),
  ('match_unavailable', 10, t.sel('void:home:2')),
  ('match_unavailable', 10, t.sel('noname:home:2')),
  ('match_started', 10, t.sel('s1:home:2', 'started:home:2')),
  ('match_after_round', 10, t.sel('late:home:2')),
  ('odds_changed', 10, t.sel('s1:home:2.1')),
  ('payout_too_large', 10, t.sel('h1:home:5000', 'h2:home:5000', 'h3:home:5000', 'h4:home:5000'));
select throws_ok(format('select place_bet(gen_random_uuid(), %L, %L)', stake, sel), 'P0001', code,
  code || ' for ' || coalesce(stake::text, 'null') || ' ' || left(coalesce(sel::text, 'null'), 50)) from refused;
select is((select balance from balances where user_id = t.uid(1)), 900::bigint, 'refusals cost nothing');
select is((select count(*)::int from tickets), 1, 'and create no tickets');

reset role;
create function t.changed() returns jsonb language plpgsql as $$
declare d text;
begin
  perform public.place_bet(gen_random_uuid(), 10, t.sel('s1:home:2.1', 's2:draw:3', 's3:away:9'));
exception when others then get stacked diagnostics d = pg_exception_detail; return d::jsonb;
end $$;
grant execute on function t.changed() to authenticated;
select t.login(1);
select is(t.changed(), '[{"match_id":"s1","pick":"home","odds":2.000},{"match_id":"s3","pick":"away","odds":4.000}]'::jsonb,
  'odds_changed lists the current odds of what changed');

select lives_ok($$select place_bet(gen_random_uuid(), 10, t.sel('fresh:home:2'))$$, '35 hour old odds are fine');
select lives_ok($$select place_bet(gen_random_uuid(), 890, (select t.sel(variadic array_agg('s' || n || ':home:2')) from generate_series(1, 10) n))$$,
  'ten selections and the whole balance are fine');
select is((select balance from balances where user_id = t.uid(1)), 0::bigint, 'balance can reach zero');
reset role;

select set_config('request.jwt.claims', '', true);
select throws_ok($$select place_bet(gen_random_uuid(), 10, t.sel('s1:home:2'))$$, 'P0001', 'not_signed_in', 'needs a user');
set local role anon;
select throws_ok($$select place_bet(gen_random_uuid(), 10, '[]')$$, '42501', null, 'anon may not call it');
reset role;

-- The round changed while the slip was open
delete from ticket_selections; delete from tickets; delete from balances; delete from rounds;
select ensure_round(now() - interval '14 days');
update balances set balance = 5;
select t.login(1);
select lives_ok($$select place_bet(gen_random_uuid(), 600, t.sel('s1:home:2'))$$, 'a bet can open the new round');
reset role;
select results_eq('select balance from balances b join rounds r on r.id = b.round_id order by r.starts_at',
  'values (5::bigint), (400::bigint)', 'and is charged to its fresh 1000');

select * from finish();
rollback;
