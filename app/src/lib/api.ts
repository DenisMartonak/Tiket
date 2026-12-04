import { useMutation, useQuery } from '@tanstack/react-query'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'
import { randomUUID } from 'expo-crypto'
import { errorKey } from './errors'
import { queryClient } from './query'
import { useSession } from './session'
import { parseStake, type Pick, type SlipItem, type Sport, useSlip } from './slip'
import { supabase } from './supabase'

export type TicketStatus = 'pending' | 'won' | 'lost' | 'refunded'
export type SelectionResult = 'pending' | 'won' | 'lost' | 'void'

export interface Match {
  id: string
  home: string
  away: string
  sport: Sport
  league: string
  startsAt: string
  odds: Record<Pick, number>
  oddsUpdatedAt: string
}

export interface Round {
  id: number
  number: number
  starts_at: string
  ends_at: string
  closed_at: string | null
}

export interface LeaderboardRow {
  user_id: string
  name: string
  avatar_path: string | null
  total_score: number
  round_balance: number
  rank: number
}

export interface Ticket {
  id: string
  stake: number
  total_odds: number
  potential_payout: number
  payout: number
  status: TicketStatus
  created_at: string
  settled_at: string | null
  ticket_selections: {
    match_id: string
    pick: Pick
    odds: number
    result: SelectionResult
    matches: {
      home_name: string
      away_name: string
      starts_at: string
      home_score: number | null
      away_score: number | null
      leagues: { code: string; sport: Sport }
    }
  }[]
}

export interface RoundResult {
  profit: number
  final_balance: number
  rounds: { number: number }
}

const TICKET = `id, stake, total_odds, potential_payout, payout, status, created_at, settled_at,
  ticket_selections (match_id, pick, odds, result,
    matches (home_name, away_name, starts_at, home_score, away_score, leagues (code, sport)))`
const ODDS_MAX_AGE = 36 * 3_600_000

async function read<T>(query: PromiseLike<{ data: unknown; error: unknown }>): Promise<T> {
  const { data, error } = await query
  if (error) throw error
  return data as T
}

async function fetchRounds() {
  const now = new Date().toISOString()
  const started = await read<Round[]>(supabase.from('rounds').select('*').lte('starts_at', now).order('number', { ascending: false }).limit(5))
  return {
    current: started.find((r) => new Date(r.ends_at).getTime() > Date.now()) ?? null,
    finishing: started.filter((r) => !r.closed_at && new Date(r.ends_at).getTime() <= Date.now()),
  }
}

/** The current round, and earlier ones still waiting for results. */
export const useRounds = () => useQuery({ queryKey: ['rounds'], queryFn: fetchRounds })

export const useMatches = () =>
  useQuery({
    queryKey: ['matches'],
    refetchInterval: 5 * 60_000,
    queryFn: async (): Promise<Match[]> => {
      const { current } = await fetchRounds()
      let query = supabase
        .from('matches')
        .select('id, home_name, away_name, starts_at, odds_home, odds_draw, odds_away, odds_updated_at, leagues!inner (code, sport, sort)')
        .eq('status', 'scheduled')
        .gt('starts_at', new Date().toISOString())
        .gt('odds_updated_at', new Date(Date.now() - ODDS_MAX_AGE).toISOString())
        .not('home_name', 'is', null)
        .not('away_name', 'is', null)
        .order('starts_at')
        .order('id')
      if (current) query = query.lt('starts_at', current.ends_at)
      const rows = await read<any[]>(query)
      return rows
        .sort((a, b) => a.leagues.sort - b.leagues.sort) // stable, so still by time within a league
        .map((m) => ({
          id: m.id, home: m.home_name, away: m.away_name, sport: m.leagues.sport, league: m.leagues.code, startsAt: m.starts_at,
          odds: { home: m.odds_home, draw: m.odds_draw, away: m.odds_away }, oddsUpdatedAt: m.odds_updated_at,
        }))
    },
  })

export const useLeaderboard = () =>
  useQuery({
    queryKey: ['leaderboard'],
    queryFn: () => read<LeaderboardRow[]>(supabase.from('leaderboard').select('*').order('rank').order('name')),
  })

export function useMyBalance(): number | null {
  const userId = useSession((s) => s.userId)
  return useLeaderboard().data?.find((r) => r.user_id === userId)?.round_balance ?? null
}

export function useMyTickets() {
  const userId = useSession((s) => s.userId)
  return useQuery({
    queryKey: ['tickets', 'mine'],
    enabled: !!userId,
    queryFn: () =>
      read<Ticket[]>(
        supabase.from('tickets').select(TICKET).eq('user_id', userId!)
          .order('settled_at', { ascending: false, nullsFirst: true }).order('created_at', { ascending: false }).limit(100),
      ),
  })
}

export const useTicket = (id: string) =>
  useQuery({
    queryKey: ['tickets', 'one', id],
    queryFn: () => read<Ticket | null>(supabase.from('tickets').select(TICKET).eq('id', id).maybeSingle()),
  })

export const usePlayer = (id: string | null) =>
  useQuery({
    queryKey: ['player', id],
    enabled: !!id,
    queryFn: async () => {
      const [history, tickets] = await Promise.all([
        read<RoundResult[]>(
          supabase.from('round_results').select('profit, final_balance, rounds!inner (number)').eq('user_id', id!).order('round_id', { ascending: false }),
        ),
        read<Ticket[]>(
          supabase.from('tickets').select(TICKET).eq('user_id', id!).neq('status', 'pending').order('settled_at', { ascending: false }).limit(50),
        ),
      ])
      return { history, tickets }
    },
  })

/** After anything that moves points. */
export const refreshPoints = () =>
  Promise.all(['leaderboard', 'tickets', 'rounds', 'matches', 'player'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))

export type PlaceResult =
  | { kind: 'placed'; ticketId: string }
  | { kind: 'odds_changed' }
  | { kind: 'refused'; error: unknown }

/** Bets whose reply was lost, by the ticket they were to replace. They may or may not have gone through. */
const unsure = new Map<string, string>()

async function findTicket(ref: string): Promise<string | null> {
  const userId = useSession.getState().userId
  const { data, error } = await supabase.from('tickets').select('id').eq('client_ref', ref).eq('user_id', userId!).maybeSingle()
  if (error) throw error
  return data?.id ?? null
}

export async function placeBet(): Promise<PlaceResult> {
  const slip = useSlip.getState()
  const stake = parseStake(slip.stake)
  if (stake === null) return { kind: 'refused', error: { message: 'invalid_stake' } }

  const { editing } = slip
  const key = editing?.ticketId ?? 'new'
  const placed = (ticketId: string): PlaceResult => {
    unsure.delete(key)
    if (editing) useSlip.getState().stopEdit()
    else useSlip.getState().clear()
    return { kind: 'placed', ticketId }
  }
  try {
    // If the user edited the slip after a lost reply, the first version may already be a ticket.
    const unsureRef = unsure.get(key)
    if (unsureRef && unsureRef !== slip.ref) {
      const earlier = await findTicket(unsureRef)
      if (earlier) return placed(earlier)
      unsure.delete(key)
    }
    const bet = {
      p_ref: slip.ref,
      p_stake: stake,
      p_selections: slip.items.map((i) => ({ match_id: i.matchId, pick: i.pick, odds: i.odds })),
    }
    const { data, error } = editing
      ? await supabase.rpc('replace_ticket', { p_ticket: editing.ticketId, ...bet })
      : await supabase.rpc('place_bet', bet)
    if (!error) return placed(data as string)
    if (error.message === 'odds_changed') {
      useSlip.getState().applyNewOdds(JSON.parse(error.details))
      return { kind: 'odds_changed' }
    }
    if (errorKey(error) === 'errors.network') unsure.set(key, slip.ref)
    return { kind: 'refused', error }
  } catch (error) {
    if (errorKey(error) === 'errors.network' && !unsure.has(key)) unsure.set(key, slip.ref)
    return { kind: 'refused', error }
  } finally {
    void refreshPoints()
  }
}

export const usePlaceBet = () => useMutation({ mutationFn: placeBet })

/** Until the first of its matches starts. The server checks this again. */
export const canChange = (ticket: Ticket, now: number) =>
  ticket.status === 'pending' &&
  ticket.ticket_selections.every((s) => s.result === 'void' || (s.result === 'pending' && Date.parse(s.matches.starts_at) > now))

export const useCancelTicket = () =>
  useMutation({
    mutationFn: async (id: string) => {
      try {
        // Also succeeds if the ticket is already gone, so trying again after a lost reply is fine.
        const { error } = await supabase.rpc('cancel_ticket', { p_ticket: id })
        if (error) throw error
        if (useSlip.getState().editing?.ticketId === id) useSlip.getState().stopEdit()
      } finally {
        void refreshPoints()
      }
    },
  })

/** Loads a ticket into the slip, with the odds it would get now. */
export const useEditTicket = () =>
  useMutation({
    mutationFn: async (ticket: Ticket) => {
      const open = ticket.ticket_selections.filter((s) => s.result !== 'void')
      const rows = await read<{ id: string; odds_home: number; odds_draw: number; odds_away: number }[]>(
        supabase.from('matches').select('id, odds_home, odds_draw, odds_away').in('id', open.map((s) => s.match_id)),
      )
      const items = open.map((s): SlipItem => {
        const { home_name: home, away_name: away, starts_at: startsAt, leagues } = s.matches
        const odds = rows.find((r) => r.id === s.match_id)?.[`odds_${s.pick}`] ?? s.odds
        return { matchId: s.match_id, home, away, sport: leagues.sport, startsAt, pick: s.pick, odds }
      })
      useSlip.getState().startEdit(ticket.id, items, ticket.stake)
    },
  })

async function updateProfile(values: { name?: string; avatar_path?: string | null }) {
  const { error } = await supabase.from('profiles').update(values).eq('id', useSession.getState().userId!)
  if (error) throw error
  await queryClient.invalidateQueries({ queryKey: ['leaderboard'] })
}

export const useUpdateName = () => useMutation({ mutationFn: (name: string) => updateProfile({ name: name.trim() }) })

export const useUploadAvatar = () =>
  useMutation({
    mutationFn: async ({ uri, oldPath }: { uri: string; oldPath: string | null }) => {
      let bytes: ArrayBuffer
      try {
        const image = await ImageManipulator.manipulate(uri).resize({ width: 512, height: 512 }).renderAsync()
        const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.85 })
        bytes = await (await fetch(saved.uri)).arrayBuffer()
      } catch {
        throw { message: 'picture_too_large' }
      }
      const path = `${useSession.getState().userId}/${randomUUID()}.jpg`
      const { error } = await supabase.storage.from('avatars').upload(path, bytes, { contentType: 'image/jpeg' })
      if (error) throw error
      await updateProfile({ avatar_path: path })
      // A leftover old picture does no harm, so a failure here is not worth reporting.
      if (oldPath) await supabase.storage.from('avatars').remove([oldPath])
    },
  })
