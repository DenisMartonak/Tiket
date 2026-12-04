-- Rounds before number 1 are practice: played like any other, but never counted.
create or replace function public.close_rounds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_closed int := 0;
begin
  perform pg_advisory_xact_lock(7001);
  for r in select id, number from public.rounds where closed_at is null and ends_at <= now() order by number for update loop
    -- Checked under the round lock, which place_bet also takes.
    continue when exists (select 1 from public.tickets where round_id = r.id and status = 'pending');
    if r.number >= 1 then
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

update public.settings set value = '2026-12-07' where key = 'round_anchor';
