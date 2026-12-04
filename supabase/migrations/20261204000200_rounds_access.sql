-- Rounds, registration, the leaderboard, and who may read or change what.

-- Local-date arithmetic, so rounds change at local midnight across clock changes.
create function public.round_bounds(p_at timestamptz)
returns table (number int, starts_at timestamptz, ends_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with a as (select value::date as anchor from public.settings where key = 'round_anchor'),
       n as (select anchor, floor(((p_at at time zone 'Europe/Bratislava')::date - anchor) / 14.0)::int as i from a)
  select i + 1,
         (anchor + i * 14)::timestamp at time zone 'Europe/Bratislava',
         (anchor + (i + 1) * 14)::timestamp at time zone 'Europe/Bratislava'
  from n
$$;

create function public.ensure_round(p_at timestamptz default now())
returns public.rounds
language plpgsql security definer set search_path = '' as $$
declare
  b record;
  r public.rounds;
begin
  select * into b from public.round_bounds(p_at);
  select * into r from public.rounds where rounds.number = b.number;
  if found then return r; end if;

  insert into public.rounds (number, starts_at, ends_at)
    values (b.number, b.starts_at, b.ends_at)
    on conflict on constraint rounds_number_key do nothing;
  select * into r from public.rounds where rounds.number = b.number;

  insert into public.balances (user_id, round_id)
    select id, r.id from public.profiles
    on conflict do nothing;
  return r;
end $$;

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.rounds;
begin
  insert into public.profiles (id, name) values (
    new.id,
    coalesce(nullif(btrim(left(btrim(new.raw_user_meta_data ->> 'name'), 30)), ''), 'Player'));
  r := public.ensure_round();
  insert into public.balances (user_id, round_id) values (new.id, r.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create view public.leaderboard with (security_invoker = true) as
  select p.id as user_id, p.name, p.avatar_path, p.total_score,
         coalesce(b.balance, 1000) as round_balance,
         rank() over (order by p.total_score desc) as rank
  from public.profiles p
  left join public.rounds r on r.starts_at <= now() and r.ends_at > now()
  left join public.balances b on b.user_id = p.id and b.round_id = r.id;

-- Functions are closed by default.
revoke execute on function public.round_bounds(timestamptz), public.ensure_round(timestamptz),
  public.handle_new_user() from public, anon, authenticated;
grant execute on function public.round_bounds(timestamptz), public.ensure_round(timestamptz) to service_role;

-- Reading
revoke all on public.leaderboard from anon, authenticated;
grant select on public.leagues, public.matches, public.rounds, public.profiles, public.balances,
  public.round_results, public.tickets, public.ticket_selections, public.leaderboard to authenticated;

create policy read_all on public.leagues for select to authenticated using (true);
create policy read_all on public.matches for select to authenticated using (true);
create policy read_all on public.rounds for select to authenticated using (true);
create policy read_all on public.profiles for select to authenticated using (true);
create policy read_all on public.balances for select to authenticated using (true);
create policy read_all on public.round_results for select to authenticated using (true);
create policy own_or_settled on public.tickets for select to authenticated
  using (user_id = (select auth.uid()) or status <> 'pending');
-- The inner query is itself filtered by the policy on tickets.
create policy with_ticket on public.ticket_selections for select to authenticated
  using (exists (select 1 from public.tickets t where t.id = ticket_id));

-- Changing: only your own name and picture
grant update (name, avatar_path) on public.profiles to authenticated;
create policy update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
