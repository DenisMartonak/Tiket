-- Database side of the scheduled job. All for service_role only.

create function public.apply_odds(p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select e.*, l.sport, e.odds ->> 'home' as h, e.odds ->> 'draw' as d, e.odds ->> 'away' as a
    from jsonb_to_recordset(p_rows) as e("matchId" text, "leagueId" int, "homeTeamId" int, "awayTeamId" int,
      "startsAt" timestamptz, odds jsonb)
    join public.leagues l on l.id = e."leagueId"
    order by e."matchId"
  loop
    perform public.reschedule_match(r."matchId", r."startsAt");
    insert into public.matches as m (id, league_id, home_team_id, away_team_id, home_name, away_name, starts_at,
        odds_home, odds_draw, odds_away, odds_updated_at)
      values (r."matchId", r."leagueId", r."homeTeamId", r."awayTeamId",
        (select name from public.teams where sport = r.sport and id = r."homeTeamId"),
        (select name from public.teams where sport = r.sport and id = r."awayTeamId"),
        r."startsAt", r.h::numeric, r.d::numeric, r.a::numeric, now())
      on conflict (id) do update set
        odds_home = excluded.odds_home, odds_draw = excluded.odds_draw, odds_away = excluded.odds_away,
        odds_updated_at = excluded.odds_updated_at
      where m.status = 'scheduled';
  end loop;
end $$;

create function public.apply_fixtures(p_sport text, p_rows jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  insert into public.teams (sport, id, name)
    select distinct on (x.id) p_sport, x.id, x.name
    from jsonb_array_elements(p_rows) e
    cross join lateral (values ((e -> 'home' ->> 'id')::int, e -> 'home' ->> 'name'),
                               ((e -> 'away' ->> 'id')::int, e -> 'away' ->> 'name')) x(id, name)
    on conflict (sport, id) do update set name = excluded.name;

  update public.matches m set home_name = h.name, away_name = a.name
    from public.leagues l, public.teams h, public.teams a
    where l.id = m.league_id and l.sport = p_sport
      and h.sport = p_sport and h.id = m.home_team_id and a.sport = p_sport and a.id = m.away_team_id
      and (m.home_name is null or m.away_name is null);

  for r in
    select * from jsonb_to_recordset(p_rows) as e("matchId" text, "startsAt" timestamptz, status text) order by "matchId"
  loop
    if r.status = 'cancelled' then
      perform public.void_match(r."matchId");
    elsif r.status = 'scheduled' then
      perform public.reschedule_match(r."matchId", r."startsAt");
    end if;
  end loop;
end $$;

create function public.leagues_missing_names() returns setof int
language sql stable security definer set search_path = '' as $$
  select distinct league_id from public.matches
  where status = 'scheduled' and starts_at > now() and (home_name is null or away_name is null)
  order by league_id
$$;

create function public.due_matches(p_now timestamptz, p_limit int)
returns table (id text, league_id int, sport text, home_name text, away_name text, starts_at timestamptz, attempts int)
language sql stable security definer set search_path = '' as $$
  select m.id, m.league_id, l.sport, m.home_name, m.away_name, m.starts_at, m.result_attempts
  from public.matches m join public.leagues l on l.id = m.league_id
  where m.status = 'scheduled'
    and m.starts_at <= p_now - interval '3 hours'
    and (m.next_result_check_at is null or m.next_result_check_at <= p_now)
    and exists (select 1 from public.ticket_selections s join public.tickets t on t.id = s.ticket_id
                where s.match_id = m.id and s.result = 'pending' and t.status = 'pending')
  -- NHL results are free, so they never wait behind matches blocked by the limit.
  order by (m.league_id = 234) desc, m.starts_at
  limit p_limit
$$;

create function public.record_result_attempt(p_match text, p_next timestamptz) returns void
language sql security definer set search_path = '' as $$
  update public.matches set result_attempts = result_attempts + 1, next_result_check_at = p_next
  where id = p_match and status = 'scheduled'
$$;

-- Calls the sync function. Its address and password come from Vault ('sync_url' and
-- 'cron_secret'); until both are set this does nothing.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

create function public.trigger_sync() returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_url text := (select decrypted_secret from vault.decrypted_secrets where name = 'sync_url');
  v_secret text := (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret');
begin
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 150000);
end $$;

revoke execute on function public.apply_odds(jsonb), public.apply_fixtures(text, jsonb), public.leagues_missing_names(),
  public.due_matches(timestamptz, int), public.record_result_attempt(text, timestamptz), public.trigger_sync()
  from public, anon, authenticated;
grant execute on function public.apply_odds(jsonb), public.apply_fixtures(text, jsonb), public.leagues_missing_names(),
  public.due_matches(timestamptz, int), public.record_result_attempt(text, timestamptz) to service_role;

select cron.schedule('sync', '*/10 * * * *', 'select public.trigger_sync()');
