-- Turning results into payouts, and rounds into scores.
--
-- Lock order: matches, rounds, balances, as in place_bet. The advisory lock makes the
-- settling functions run one at a time, so they cannot deadlock with each other.

create function public.resolve_tickets(p_match text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  k record;
  v_status text;
  v_payout bigint;
  v_total numeric;
  v_odds numeric;
begin
  for k in
    select t.id, t.user_id, t.round_id, t.stake from public.tickets t
    where t.status = 'pending'
      and exists (select 1 from public.ticket_selections s where s.ticket_id = t.id and s.match_id = p_match)
    order by t.id for update
  loop
    select case
        when bool_or(result = 'lost') then 'lost'
        when bool_or(result = 'pending') then 'pending'
        when bool_and(result = 'void') then 'refunded'
        else 'won' end
      into v_status from public.ticket_selections where ticket_id = k.id;
    continue when v_status = 'pending';

    v_payout := 0;
    if v_status = 'refunded' then
      v_payout := k.stake;
    elsif v_status = 'won' then
      -- Multiplied one by one to stay exact. Void selections count as 1.00.
      v_total := 1;
      for v_odds in select odds from public.ticket_selections where ticket_id = k.id and result = 'won' loop
        v_total := v_total * v_odds;
      end loop;
      v_payout := floor(k.stake * v_total);
    end if;

    update public.tickets set status = v_status, payout = v_payout, settled_at = now() where id = k.id;
    if v_payout > 0 then
      update public.balances set balance = balance + v_payout
        where user_id = k.user_id and round_id = k.round_id;
    end if;
  end loop;
end $$;

-- Hockey scores must be regulation time. Returns false if the match was already decided.
create function public.settle_match(p_match text, p_home int, p_away int) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_outcome text := case when p_home > p_away then 'home' when p_home < p_away then 'away' else 'draw' end;
begin
  if p_home is null or p_away is null or p_home < 0 or p_away < 0 then raise exception 'invalid_score'; end if;
  perform pg_advisory_xact_lock(7001);
  update public.matches
    set status = 'finished', home_score = p_home, away_score = p_away, outcome = v_outcome, next_result_check_at = null
    where id = p_match and status = 'scheduled';
  if not found then return false; end if;
  update public.ticket_selections set result = case when pick = v_outcome then 'won' else 'lost' end
    where match_id = p_match and result = 'pending';
  perform public.resolve_tickets(p_match);
  return true;
end $$;

create function public.void_match(p_match text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7001);
  update public.matches set status = 'void', next_result_check_at = null where id = p_match and status = 'scheduled';
  if not found then return false; end if;
  update public.ticket_selections set result = 'void' where match_id = p_match and result = 'pending';
  perform public.resolve_tickets(p_match);
  return true;
end $$;

-- Selections remember the start they were placed with, so several small moves add up.
create function public.reschedule_match(p_match text, p_starts_at timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(7001);
  update public.matches set starts_at = p_starts_at, result_attempts = 0, next_result_check_at = null
    where id = p_match and status = 'scheduled' and starts_at <> p_starts_at;
  if not found then return; end if;
  update public.ticket_selections set result = 'void'
    where match_id = p_match and result = 'pending' and p_starts_at > starts_at + interval '48 hours';
  perform public.resolve_tickets(p_match);
end $$;

create function public.close_rounds() returns int
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_closed int := 0;
begin
  perform pg_advisory_xact_lock(7001);
  for r in select id from public.rounds where closed_at is null and ends_at <= now() order by number for update loop
    -- Checked under the round lock, which place_bet also takes.
    continue when exists (select 1 from public.tickets where round_id = r.id and status = 'pending');
    insert into public.round_results (user_id, round_id, final_balance, profit)
      select user_id, round_id, balance, greatest(0, balance - 1000) from public.balances where round_id = r.id;
    update public.profiles p set total_score = p.total_score + x.profit
      from public.round_results x where x.round_id = r.id and x.user_id = p.id and x.profit > 0;
    update public.rounds set closed_at = now() where id = r.id;
    v_closed := v_closed + 1;
  end loop;
  return v_closed;
end $$;

create view public.matches_waiting_for_result with (security_invoker = true) as
  select m.id as match_id, l.code as league, m.home_name, m.away_name, m.starts_at, count(*) as pending_tickets
  from public.matches m
  join public.leagues l on l.id = m.league_id
  join public.ticket_selections s on s.match_id = m.id and s.result = 'pending'
  join public.tickets t on t.id = s.ticket_id and t.status = 'pending'
  where m.status = 'scheduled' and m.starts_at < now()
  group by m.id, l.code
  order by m.starts_at;

revoke execute on function public.resolve_tickets(text), public.settle_match(text, int, int), public.void_match(text),
  public.reschedule_match(text, timestamptz), public.close_rounds() from public, anon, authenticated;
grant execute on function public.settle_match(text, int, int), public.void_match(text),
  public.reschedule_match(text, timestamptz), public.close_rounds() to service_role;
revoke all on public.matches_waiting_for_result from anon, authenticated;
grant select on public.matches_waiting_for_result to service_role;
