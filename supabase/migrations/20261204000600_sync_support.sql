-- A log of every request to the limited odds feed, successful or not.
create table public.feed_requests (
  id bigint generated always as identity primary key,
  purpose text not null check (purpose in ('odds_reserved', 'odds_optional', 'result', 'fixtures')),
  endpoint text not null,
  ok boolean not null,
  created_at timestamptz not null default now()
);
create index feed_requests_recent on public.feed_requests (created_at);
alter table public.feed_requests enable row level security;
revoke all on public.feed_requests from anon, authenticated;
grant all on public.feed_requests to service_role;

create function public.feed_usage() returns table (total int, extras int)
language sql stable security definer set search_path = '' as $$
  select count(*)::int, (count(*) filter (where purpose <> 'odds_reserved'))::int
  from public.feed_requests where created_at > now() - interval '31 days'
$$;
revoke execute on function public.feed_usage() from public, anon, authenticated;
grant execute on function public.feed_usage() to service_role;
