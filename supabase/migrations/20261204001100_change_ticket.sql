-- Cancelling and editing a ticket, until the first of its matches starts.
-- Lock order as everywhere: matches, rounds, tickets, balances.

-- Returns false if the user has no such ticket, so repeating a cancellation is harmless.
create function public.cancel_ticket(p_ticket uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  k public.tickets;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  perform 1 from public.matches
    where id in (select s.match_id from public.ticket_selections s join public.tickets t on t.id = s.ticket_id
                 where t.id = p_ticket and t.user_id = v_user)
    order by id for share;
  perform 1 from public.rounds
    where id = (select round_id from public.tickets where id = p_ticket and user_id = v_user) for share;
  select * into k from public.tickets where id = p_ticket and user_id = v_user for update;
  if not found then return false; end if;

  if k.status <> 'pending' or exists (
    select 1 from public.ticket_selections s join public.matches m on m.id = s.match_id
    where s.ticket_id = k.id
      and (s.result in ('won', 'lost') or (s.result = 'pending' and m.starts_at <= clock_timestamp()))
  ) then raise exception 'ticket_locked'; end if;

  update public.balances set balance = balance + k.stake where user_id = v_user and round_id = k.round_id;
  delete from public.tickets where id = k.id;
  return true;
end $$;

-- Swaps a ticket for a new one at today's odds. If the new one is refused, the old one stays.
create function public.replace_ticket(p_ticket uuid, p_ref uuid, p_stake bigint, p_selections jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_new uuid;
begin
  -- Old and new matches together, so that two edits cannot wait for each other.
  if jsonb_typeof(p_selections) = 'array' then
    perform 1 from public.matches
      where id in (select e ->> 'match_id' from jsonb_array_elements(p_selections) e
                   union select s.match_id from public.ticket_selections s join public.tickets t on t.id = s.ticket_id
                         where t.id = p_ticket and t.user_id = auth.uid())
      order by id for share;
  end if;
  if not public.cancel_ticket(p_ticket) then
    -- Either a repeat of an edit that already went through, or the ticket is gone.
    select id into v_new from public.tickets where user_id = auth.uid() and client_ref = p_ref;
    if not found then raise exception 'ticket_gone'; end if;
    return v_new;
  end if;
  return public.place_bet(p_ref, p_stake, p_selections);
end $$;

revoke execute on function public.cancel_ticket(uuid), public.replace_ticket(uuid, uuid, bigint, jsonb) from public, anon;
grant execute on function public.cancel_ticket(uuid), public.replace_ticket(uuid, uuid, bigint, jsonb) to authenticated;
