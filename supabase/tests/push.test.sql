begin;
\ir _helpers.psql
select no_plan();
select t.open_round();
select t.new_user(1, 'Anna'); select t.new_user(2, 'Peter'); select t.new_user(3, 'NoPhone');

-- A ticket that is settled straight away.
create function t.settled(n int, p_status text default 'won') returns uuid language plpgsql as $$
declare v uuid;
begin
  insert into public.tickets (client_ref, user_id, round_id, stake, total_odds, potential_payout)
    select gen_random_uuid(), t.uid(n), id, 100, 2, 200 from public.rounds limit 1 returning id into v;
  update public.tickets set status = p_status, payout = case p_status when 'won' then 200 else 0 end, settled_at = now() where id = v;
  return v;
end $$;

select t.login(1);
select register_push_token('phone-a', 'sk');
select register_push_token('phone-a2', 'fr');
reset role;
select is((select lang from push_tokens where token = 'phone-a'), 'sk', 'the language is stored');
select is((select lang from push_tokens where token = 'phone-a2'), 'en', 'an unsupported language becomes English');

create temp table k as select t.settled(1) as id;
select is((select count(*)::int from push_outbox), 2, 'one notification per phone');
update tickets set status = 'won' where id = (select id from k);
select is((select count(*)::int from push_outbox), 2, 'touching a settled ticket queues nothing more');
select t.settled(3);
select is((select count(*)::int from push_outbox), 2, 'no phone, no notification');

select results_eq('select token, lang, status, stake, payout from claim_pushes(10) order by token',
  $$values ('phone-a', 'sk', 'won', 100::bigint, 200::bigint), ('phone-a2', 'en', 'won', 100, 200)$$, 'claiming returns what to send');
select is_empty('select * from claim_pushes(10)', 'a claimed notification is not claimed again');

select finish_push((select id from k), 'phone-a', 'sent');
select is((select state from push_outbox where token = 'phone-a'), 'sent', 'sent is recorded');

select finish_push((select id from k), 'phone-a2', 'retry');
select is_empty('select * from claim_pushes(10)', 'a retry waits');
update push_outbox set next_attempt_at = now() where token = 'phone-a2';
select is((select count(*)::int from claim_pushes(10)), 1, 'then is claimed again');
select finish_push((select id from k), 'phone-a2', 'retry');
update push_outbox set next_attempt_at = now() where token = 'phone-a2';
select claim_pushes(10);
select finish_push((select id from k), 'phone-a2', 'retry');
select is((select state from push_outbox where token = 'phone-a2'), 'failed', 'the third failure is final');

-- Dead phones
select t.settled(1); select t.settled(1);
select finish_push((select ticket_id from claim_pushes(1) where true limit 1), 'phone-a2', 'dead_token');
select is((select count(*)::int from push_tokens where token = 'phone-a2'), 0, 'a dead token is deleted');
select is((select count(*)::int from push_outbox where token = 'phone-a2' and state in ('queued', 'sending')), 0, 'with its queue');

-- Old news is dropped
update push_outbox set created_at = now() - interval '25 hours', state = 'queued', next_attempt_at = now();
select is_empty('select * from claim_pushes(10)', 'notifications older than a day are not sent');

-- A shared phone
delete from push_outbox;
select t.settled(1);
select t.login(2);
select unregister_push_token('phone-a');
reset role;
select is((select user_id from push_tokens where token = 'phone-a'), t.uid(1), 'cannot unregister someone else''s phone');
select t.login(2);
select register_push_token('phone-a', 'de');
reset role;
select is((select user_id from push_tokens where token = 'phone-a'), t.uid(2), 'signing in moves the phone to the new user');
select is_empty('select * from push_outbox', 'the previous user''s queued notification is gone');
select t.settled(1);
select is_empty('select * from push_outbox', 'and gets no new ones there');
select t.settled(2, 'lost');
select is((select status from claim_pushes(10)), 'lost', 'the new user does');
select t.login(2);
select unregister_push_token('phone-a');
reset role;
select is_empty('select * from push_tokens', 'signing out removes the phone');

select t.login(1);
select throws_ok(q, '42501', null, 'denied: ' || q) from unnest(array['select * from push_tokens', 'select * from push_outbox',
  'select * from claim_pushes(1)', $$select finish_push(gen_random_uuid(), 'x', 'sent')$$]) q;
select throws_ok($$select register_push_token('', 'sk')$$, 'P0001', 'invalid_token', 'an empty token is refused');
reset role;
set local role anon;
select throws_ok($$select register_push_token('x', 'sk')$$, '42501', null, 'anon cannot register');
reset role;
select * from finish();
rollback;
