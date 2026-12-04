-- The only way to place a bet. Every rule is checked here, in one transaction.
--
-- Locks are taken in the order matches, round, balance. Settlement and round closing
-- rely on that order (see the settlement migration).

create function public.place_bet(p_ref uuid, p_stake bigint, p_selections jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_round public.rounds;
  v_balance bigint;
  v_ticket uuid;
  v_count int;
  v_total numeric := 1;
  v_payout numeric;
  v_changed jsonb := '[]';
  s record;
begin
  if v_user is null or not exists (select 1 from public.profiles where id = v_user) then
    raise exception 'not_signed_in';
  end if;

  if jsonb_typeof(p_selections) = 'array' then
    perform 1 from public.matches
      where id in (select e ->> 'match_id' from jsonb_array_elements(p_selections) e)
      order by id for share;
  end if;

  v_round := public.ensure_round();
  perform 1 from public.rounds where id = v_round.id for share;
  insert into public.balances (user_id, round_id) values (v_user, v_round.id) on conflict do nothing;
  select balance into v_balance from public.balances
    where user_id = v_user and round_id = v_round.id for update;

  -- A repeat of a bet that already went through. Checked after locking, so parallel
  -- retries wait for the first one, and before validation, so a late retry still succeeds.
  select id into v_ticket from public.tickets where user_id = v_user and client_ref = p_ref;
  if found then return v_ticket; end if;

  if p_ref is null or p_stake is null or p_stake < 1 then raise exception 'invalid_stake'; end if;
  if jsonb_typeof(p_selections) is distinct from 'array' then raise exception 'invalid_selection'; end if;
  v_count := jsonb_array_length(p_selections);
  if v_count = 0 then raise exception 'invalid_selection'; end if;
  if v_count > 10 then raise exception 'too_many_selections'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_selections) e
    where jsonb_typeof(e) <> 'object'
       or jsonb_typeof(e -> 'match_id') is distinct from 'string'
       or jsonb_typeof(e -> 'odds') is distinct from 'number'
       or (e ->> 'pick') is null or (e ->> 'pick') not in ('home', 'draw', 'away')
  ) then raise exception 'invalid_selection'; end if;
  if (select count(distinct e ->> 'match_id') from jsonb_array_elements(p_selections) e) < v_count then
    raise exception 'duplicate_match';
  end if;

  for s in
    select e.match_id, e.pick, e.odds as seen, m.id, m.status, m.starts_at, m.odds_updated_at, m.home_name, m.away_name,
           m.odds_home, m.odds_draw, m.odds_away,
           case e.pick when 'home' then m.odds_home when 'draw' then m.odds_draw else m.odds_away end as odds
    from jsonb_to_recordset(p_selections) as e(match_id text, pick text, odds numeric)
    left join public.matches m on m.id = e.match_id
  loop
    if s.id is null or s.status <> 'scheduled' or s.home_name is null or s.away_name is null
       or s.odds_home is null or s.odds_draw is null or s.odds_away is null
       or s.odds_updated_at is null or s.odds_updated_at < now() - interval '36 hours' then
      raise exception 'match_unavailable';
    end if;
    if s.starts_at <= clock_timestamp() then raise exception 'match_started'; end if;
    if s.starts_at >= v_round.ends_at then raise exception 'match_after_round'; end if;
    if s.odds <> s.seen then
      v_changed := v_changed || jsonb_build_object('match_id', s.match_id, 'pick', s.pick, 'odds', s.odds);
    end if;
    v_total := v_total * s.odds;
  end loop;

  if jsonb_array_length(v_changed) > 0 then
    raise exception 'odds_changed' using detail = v_changed::text;
  end if;
  if p_stake > v_balance then raise exception 'insufficient_points'; end if;
  v_payout := floor(p_stake * v_total);
  if v_payout > 1e15 then raise exception 'payout_too_large'; end if;

  update public.balances set balance = balance - p_stake where user_id = v_user and round_id = v_round.id;
  insert into public.tickets (client_ref, user_id, round_id, stake, total_odds, potential_payout)
    values (p_ref, v_user, v_round.id, p_stake, trim_scale(v_total), v_payout)
    returning id into v_ticket;
  insert into public.ticket_selections (ticket_id, match_id, pick, odds, starts_at)
    select v_ticket, e.match_id, e.pick,
           case e.pick when 'home' then m.odds_home when 'draw' then m.odds_draw else m.odds_away end, m.starts_at
    from jsonb_to_recordset(p_selections) as e(match_id text, pick text)
    join public.matches m on m.id = e.match_id;
  return v_ticket;
end $$;

revoke execute on function public.place_bet(uuid, bigint, jsonb) from public, anon;
grant execute on function public.place_bet(uuid, bigint, jsonb) to authenticated;
