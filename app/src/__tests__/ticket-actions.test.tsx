import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import { TicketActions } from '@/components/TicketActions'
import en from '@/i18n/locales/en.json'
import type { Ticket } from '@/lib/api'
import { queryClient } from '@/lib/query'
import { useSlip } from '@/lib/slip'
import { supabase } from '@/lib/supabase'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
const rpc = jest.spyOn(supabase, 'rpc')
const current = [{ id: 'a', odds_home: 1.5, odds_draw: 4, odds_away: 5 }]
jest.spyOn(supabase, 'from').mockImplementation((() => ({ select: () => ({ in: async () => ({ data: current, error: null }) }) })) as any)

const FUTURE = '2030-01-01T00:00:00Z'
const PAST = '2020-01-01T00:00:00Z'
const pick = (id: string, over: { starts_at?: string; result?: string } = {}) => ({
  match_id: id, pick: 'home', odds: 1.87, result: over.result ?? 'pending',
  matches: { home_name: 'Slovan', away_name: 'Košice', starts_at: over.starts_at ?? FUTURE, home_score: null, away_score: null, leagues: { code: 'sk_hockey', sport: 'hockey' } },
})
const ticket = (picks: ReturnType<typeof pick>[], status = 'pending') =>
  ({ id: 't1', stake: 300, total_odds: 2, potential_payout: 600, payout: 0, status, created_at: PAST, settled_at: null, ticket_selections: picks }) as unknown as Ticket
const done = jest.fn()
const open = (x: Ticket) => render(<QueryClientProvider client={queryClient}><TicketActions ticket={x} onCancelled={done} /></QueryClientProvider>)
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }))

beforeEach(() => {
  jest.clearAllMocks()
  useSlip.getState().clear()
})

test.each([
  ['one match has started', ticket([pick('a'), pick('b', { starts_at: PAST })])],
  ['one pick is already decided', ticket([pick('a'), pick('b', { result: 'won' })])],
  ['it is settled', ticket([pick('a')], 'lost')],
])('nothing can be changed once %s', async (_why, x) => {
  await open(x)
  expect(screen.queryAllByRole('button')).toHaveLength(0)
})

test('cancelling asks first, then gives the points back', async () => {
  await open(ticket([pick('a'), pick('b', { result: 'void', starts_at: PAST })]))
  await press(en.ticket.cancel)
  expect(rpc).not.toHaveBeenCalled()
  expect(screen.getByText(/300 points/)).toBeTruthy()
  await press(en.ticket.cancelNo)
  await press(en.ticket.cancel)
  rpc.mockResolvedValueOnce({ data: true, error: null } as any)
  await press(en.ticket.cancelYes)
  await waitFor(() => expect(done).toHaveBeenCalled())
  expect(rpc.mock.calls).toEqual([['cancel_ticket', { p_ticket: 't1' }]])
})

test('a refused cancellation is explained', async () => {
  await open(ticket([pick('a')]))
  await press(en.ticket.cancel)
  rpc.mockResolvedValueOnce({ data: null, error: { message: 'ticket_locked', code: 'P0001' } } as any)
  await press(en.ticket.cancelYes)
  expect(await screen.findByText(en.errors.ticket_locked)).toBeTruthy()
  expect(done).not.toHaveBeenCalled()
})

test('editing opens the slip with the current odds and without called-off matches', async () => {
  await open(ticket([pick('a'), pick('b', { result: 'void' })]))
  await press(en.ticket.edit)
  await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/slip'))
  expect(useSlip.getState().items.map((i) => [i.matchId, i.pick, i.odds])).toEqual([['a', 'home', 1.5]])
  expect(useSlip.getState().editing).toEqual({ ticketId: 't1', stake: 300 })
})
