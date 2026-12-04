-- Phones, and the queue of notifications waiting to be sent.

create table public.push_tokens (
  token text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  lang text not null check (lang in ('sk', 'cs', 'en', 'de', 'hu')),
  updated_at timestamptz not null default now()
);
create index push_tokens_by_user on public.push_tokens (user_id);

-- 'sending' rows left behind by a crash are never resent: a lost notification is
-- better than a duplicate one.
create table public.push_outbox (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  token text not null,
  state text not null default 'queued' check (state in ('queued', 'sending', 'sent', 'failed')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (ticket_id, token)
);
create index push_outbox_due on public.push_outbox (next_attempt_at) where state = 'queued';

alter table public.push_tokens enable row level security;
alter table public.push_outbox enable row level security;
revoke all on public.push_tokens, public.push_outbox from anon, authenticated;
grant all on public.push_tokens, public.push_outbox to service_role;

create function public.queue_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.push_outbox (ticket_id, token)
    select new.id, token from public.push_tokens where user_id = new.user_id
    on conflict do nothing;
  return null;
end $$;
create trigger on_ticket_settled after update of status on public.tickets
  for each row when (old.status = 'pending' and new.status <> 'pending')
  execute function public.queue_push();

create function public.register_push_token(p_token text, p_lang text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  if coalesce(btrim(p_token), '') = '' or char_length(p_token) > 4096 then raise exception 'invalid_token'; end if;
  -- The phone changed hands: the previous user's news must not appear on it.
  delete from public.push_outbox o using public.push_tokens p
    where p.token = p_token and p.user_id <> v_user and o.token = p_token;
  insert into public.push_tokens (token, user_id, lang)
    values (p_token, v_user, case when p_lang in ('sk', 'cs', 'en', 'de', 'hu') then p_lang else 'en' end)
    on conflict (token) do update set user_id = excluded.user_id, lang = excluded.lang, updated_at = now();
end $$;

create function public.unregister_push_token(p_token text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_tokens where token = p_token and user_id = auth.uid();
  if found then delete from public.push_outbox where token = p_token; end if;
end $$;

create function public.claim_pushes(p_limit int)
returns table (ticket_id uuid, token text, lang text, status text, stake bigint, payout bigint)
language sql security definer set search_path = '' as $$
  with due as (
    select o.ticket_id, o.token from public.push_outbox o
    where o.state = 'queued' and o.next_attempt_at <= now() and o.created_at > now() - interval '24 hours'
    order by o.created_at limit p_limit for update skip locked
  ), claimed as (
    update public.push_outbox o set state = 'sending', attempts = o.attempts + 1
    from due where o.ticket_id = due.ticket_id and o.token = due.token
    returning o.ticket_id, o.token
  )
  select c.ticket_id, c.token, p.lang, t.status, t.stake, t.payout
  from claimed c
  join public.push_tokens p on p.token = c.token
  join public.tickets t on t.id = c.ticket_id
$$;

create function public.finish_push(p_ticket uuid, p_token text, p_result text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_result = 'dead_token' then
    delete from public.push_tokens where token = p_token;
    delete from public.push_outbox where token = p_token and state in ('queued', 'sending');
  elsif p_result = 'sent' then
    update public.push_outbox set state = 'sent' where ticket_id = p_ticket and token = p_token;
  elsif p_result = 'retry' then
    update public.push_outbox
      set state = case when attempts >= 3 then 'failed' else 'queued' end, next_attempt_at = now() + interval '5 minutes'
      where ticket_id = p_ticket and token = p_token and state = 'sending';
  else
    raise exception 'invalid_result';
  end if;
end $$;

revoke execute on function public.queue_push(), public.register_push_token(text, text), public.unregister_push_token(text),
  public.claim_pushes(int), public.finish_push(uuid, text, text) from public, anon, authenticated;
grant execute on function public.register_push_token(text, text), public.unregister_push_token(text) to authenticated;
grant execute on function public.claim_pushes(int), public.finish_push(uuid, text, text) to service_role;
