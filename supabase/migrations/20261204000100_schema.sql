-- Tables for the betting game. All rules live in later migrations' functions.

create table public.settings (
  key text primary key,
  value text not null
);
-- Monday on which round 1 starts (local date in Europe/Bratislava).
insert into public.settings (key, value) values ('round_anchor', '2026-11-30');

create table public.leagues (
  id int primary key,                       -- OddsPapi tournament ID
  sport text not null check (sport in ('hockey', 'football')),
  code text not null unique,                -- translated by the app
  sort int not null,
  active boolean not null default true
);
insert into public.leagues (id, sport, code, sort) values
  (234, 'hockey',   'nhl',         1),
  (236, 'hockey',   'sk_hockey',   2),
  (237, 'hockey',   'cz_hockey',   3),
  (256, 'hockey',   'at_hockey',   4),
  (211, 'football', 'sk_football', 5),
  (172, 'football', 'cz_football', 6),
  (45,  'football', 'at_football', 7),
  (23,  'football', 'it_football', 8);

create table public.teams (
  sport text not null check (sport in ('hockey', 'football')),
  id int not null,
  name text not null,
  primary key (sport, id)
);

create table public.matches (
  id text primary key,                      -- OddsPapi fixture ID
  league_id int not null references public.leagues (id),
  home_team_id int not null,
  away_team_id int not null,
  home_name text,                           -- null until the team is known
  away_name text,
  starts_at timestamptz not null,
  status text not null default 'scheduled' check (status in ('scheduled', 'finished', 'void')),
  odds_home numeric(8, 3) check (odds_home > 1),
  odds_draw numeric(8, 3) check (odds_draw > 1),
  odds_away numeric(8, 3) check (odds_away > 1),
  odds_updated_at timestamptz,
  -- Hockey scores are regulation time only.
  home_score int check (home_score >= 0),
  away_score int check (away_score >= 0),
  outcome text check (outcome in ('home', 'draw', 'away')),
  result_attempts int not null default 0,
  next_result_check_at timestamptz,
  check ((status = 'finished') = (outcome is not null)),
  check ((outcome is null) = (home_score is null) and (outcome is null) = (away_score is null))
);
create index matches_upcoming on public.matches (starts_at) where status = 'scheduled';

create table public.rounds (
  id bigint generated always as identity primary key,
  number int not null unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  closed_at timestamptz,
  check (ends_at > starts_at)
);

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null check (name = btrim(name) and char_length(name) between 1 and 30),
  avatar_path text,
  total_score bigint not null default 0 check (total_score >= 0),
  created_at timestamptz not null default now()
);

create table public.balances (
  user_id uuid not null references public.profiles (id) on delete cascade,
  round_id bigint not null references public.rounds (id),
  balance bigint not null default 1000 check (balance >= 0),
  primary key (user_id, round_id)
);

create table public.round_results (
  user_id uuid not null references public.profiles (id) on delete cascade,
  round_id bigint not null references public.rounds (id),
  final_balance bigint not null,
  profit bigint not null check (profit >= 0),
  primary key (user_id, round_id)
);

create table public.tickets (
  id uuid primary key default gen_random_uuid(),
  client_ref uuid not null,                 -- chosen by the app, makes retries safe
  user_id uuid not null references public.profiles (id) on delete cascade,
  round_id bigint not null references public.rounds (id),
  stake bigint not null check (stake >= 1),
  total_odds numeric not null,
  potential_payout bigint not null,
  status text not null default 'pending' check (status in ('pending', 'won', 'lost', 'refunded')),
  payout bigint not null default 0 check (payout >= 0),
  created_at timestamptz not null default now(),
  settled_at timestamptz,
  unique (user_id, client_ref),
  check ((status = 'pending') = (settled_at is null))
);
create index tickets_by_user on public.tickets (user_id, created_at desc);
create index tickets_pending_by_round on public.tickets (round_id) where status = 'pending';

create table public.ticket_selections (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  match_id text not null references public.matches (id),
  pick text not null check (pick in ('home', 'draw', 'away')),
  odds numeric(8, 3) not null check (odds > 1),
  starts_at timestamptz not null,           -- the match's start when the bet was placed
  result text not null default 'pending' check (result in ('pending', 'won', 'lost', 'void')),
  primary key (ticket_id, match_id)
);
create index selections_by_match on public.ticket_selections (match_id) where result = 'pending';

-- Closed by default. Later migrations grant exactly what the app needs.
do $$
declare t text;
begin
  foreach t in array array['settings', 'leagues', 'teams', 'matches', 'rounds', 'profiles',
    'balances', 'round_results', 'tickets', 'ticket_selections']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
