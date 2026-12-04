-- The agreed leagues, in the order the app shows them.
insert into public.leagues (id, sport, code, sort) values
  (17, 'football', 'en_football', 6),
  (8,  'football', 'es_football', 8),
  (35, 'football', 'de_football', 9),
  (7,  'football', 'ucl',         10);
update public.leagues l set sort = x.sort
  from (values (236, 1), (237, 2), (234, 3), (211, 4), (172, 5), (23, 7), (256, 11), (45, 12)) x(id, sort)
  where l.id = x.id;

-- No longer offered. Without fresh odds their matches cannot be bet on, but existing bets are still settled.
update public.leagues set active = false where code in ('at_hockey', 'at_football');
update public.matches set odds_updated_at = null
  where status = 'scheduled' and league_id in (select id from public.leagues where not active);

-- Practice tickets, decided or not, are cleared when the practice round ends.
create or replace function public.close_rounds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_closed int := 0;
begin
  perform pg_advisory_xact_lock(7001);
  for r in select id, number from public.rounds where closed_at is null and ends_at <= now() order by number for update loop
    if r.number < 1 then
      delete from public.tickets where round_id = r.id;
    else
      -- Checked under the round lock, which place_bet also takes.
      continue when exists (select 1 from public.tickets where round_id = r.id and status = 'pending');
      insert into public.round_results (user_id, round_id, final_balance, profit)
        select user_id, round_id, balance, greatest(0, balance - 1000) from public.balances where round_id = r.id;
      update public.profiles p set total_score = p.total_score + x.profit
        from public.round_results x where x.round_id = r.id and x.user_id = p.id and x.profit > 0;
    end if;
    update public.rounds set closed_at = now() where id = r.id;
    v_closed := v_closed + 1;
  end loop;
  return v_closed;
end $$;
