begin;
\ir _helpers.psql
select no_plan();
insert into feed_requests (purpose, endpoint, ok, created_at) values
  ('odds_reserved', 'x', true, now()), ('odds_optional', 'x', false, now()), ('result', 'x', true, now() - interval '30 days'),
  ('result', 'x', true, now() - interval '32 days');
select results_eq('select total, extras from feed_usage()', 'values (3, 2)', 'counts 31 days, failures included');
select t.login(1);
select throws_ok('select * from feed_usage()', '42501', null, 'not for users');
reset role;
select * from finish();
rollback;
