import { QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native'
import SlipScreen from '@/app/slip'
import en from '@/i18n/locales/en.json'
import { queryClient } from '@/lib/query'
import { useSession } from '@/lib/session'
import { useSlip } from '@/lib/slip'
import { supabase } from '@/lib/supabase'

const mockReplace = jest.fn()
const mockDismissTo = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, dismissTo: mockDismissTo, back: jest.fn() }), Stack: { Screen: () => null } }))
jest.mock('@/lib/push', () => ({ askAfterFirstBet: jest.fn() }))

const rpc = jest.spyOn(supabase, 'rpc')
let balanceReads = 0
let earlierTicket: { id: string } | null = null
jest.spyOn(supabase, 'from').mockImplementation(((table: string) => {
  const rows = table === 'leaderboard' ? [{ user_id: 'me', name: 'Me', avatar_path: null, total_score: 0, round_balance: 1000, rank: 1 }] : []
  const chain: any = new Proxy({}, {
    get: (_t, key) => {
      if (key === 'maybeSingle') return async () => ({ data: earlierTicket, error: null })
      if (key === 'then') {
        if (table === 'leaderboard') balanceReads++
        return (ok: any) => Promise.resolve({ data: rows, error: null }).then(ok)
      }
      return () => chain
    },
  })
  return chain
}) as any)

const reply = (data: unknown, error: unknown = null) => rpc.mockResolvedValueOnce({ data, error } as any)
const offline = () => reply(null, { message: 'TypeError: Network request failed', code: '' })
const refs = () => rpc.mock.calls.map(([, args]) => (args as any).p_ref)
const button = (name: string) => screen.getByRole('button', { name })
const press = (name: string) => fireEvent.press(button(name))
const typeStake = (text: string) => fireEvent.changeText(screen.getByLabelText(en.slip.stake), text)

async function open(startsAt = '2030-01-01T00:00:00Z') {
  useSession.setState({ userId: 'me', loading: false })
  useSlip.getState().clear()
  useSlip.getState().toggle({ id: 'm1', home: 'Slovan', away: 'Košice', sport: 'hockey', startsAt, odds: { home: 1.87, draw: 4, away: 3 } }, 'home')
  await render(<QueryClientProvider client={queryClient}><SlipScreen /></QueryClientProvider>)
}

beforeEach(() => {
  rpc.mockReset()
  mockReplace.mockReset()
  mockDismissTo.mockReset()
  queryClient.clear()
  balanceReads = 0
  earlierTicket = null
})

test('places the bet, empties the slip and opens the ticket', async () => {
  await open()
  await typeStake('100')
  expect(screen.getByText('187')).toBeTruthy()
  reply('t1')
  await press(en.slip.place)
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/ticket/t1'))
  expect(rpc).toHaveBeenCalledWith('place_bet', { p_ref: expect.any(String), p_stake: 100, p_selections: [{ match_id: 'm1', pick: 'home', odds: 1.87 }] })
  expect(useSlip.getState().items).toEqual([])
})

test.each(['', '12.5', '1 000', '-5', '0'])('stake %j cannot be placed', async (stake) => {
  await open()
  await typeStake(stake)
  expect(button(en.slip.place)).toBeDisabled()
  await press(en.slip.place)
  expect(rpc).not.toHaveBeenCalled()
})

test('a stake above the balance cannot be placed', async () => {
  await open()
  await typeStake('1001')
  expect(await screen.findByText(en.errors.insufficient_points)).toBeTruthy()
  expect(button(en.slip.place)).toBeDisabled()
})

test('trying again after a lost reply sends the same bet', async () => {
  await open()
  await typeStake('100')
  offline()
  await press(en.slip.place)
  expect(await screen.findByText(en.errors.network)).toBeTruthy()
  reply('t1')
  await press(en.slip.place)
  await waitFor(() => expect(mockReplace).toHaveBeenCalled())
  expect(refs()[0]).toBe(refs()[1])
})

test('editing the slip after a lost reply does not place a second bet if the first went through', async () => {
  await open()
  await typeStake('100')
  offline()
  await press(en.slip.place)
  await screen.findByText(en.errors.network)
  earlierTicket = { id: 't-first' }
  await typeStake('200')
  await press(en.slip.place)
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/ticket/t-first'))
  expect(rpc).toHaveBeenCalledTimes(1)
})

test('changed odds are shown and need a second tap', async () => {
  await open()
  await typeStake('100')
  reply(null, { message: 'odds_changed', code: 'P0001', details: '[{"match_id":"m1","pick":"home","odds":1.5}]' })
  await press(en.slip.place)
  expect(await screen.findByText(en.errors.odds_changed)).toBeTruthy()
  expect(screen.getAllByText('1.50').length).toBeGreaterThan(0)
  expect(screen.getByText('150')).toBeTruthy()
  expect(rpc).toHaveBeenCalledTimes(1)
  reply('t1')
  await press(en.slip.placeNewOdds)
  await waitFor(() => expect(mockReplace).toHaveBeenCalled())
  expect(refs()[0]).not.toBe(refs()[1])
})

test('a refusal is explained and the balance is read again', async () => {
  await open()
  await typeStake('100')
  await waitFor(() => expect(balanceReads).toBeGreaterThan(0))
  const before = balanceReads
  reply(null, { message: 'match_after_round', code: 'P0001' })
  await press(en.slip.place)
  expect(await screen.findByText(en.errors.match_after_round)).toBeTruthy()
  await waitFor(() => expect(balanceReads).toBeGreaterThan(before))
})

test('a started match blocks the slip until it is removed', async () => {
  await open('2020-01-01T00:00:00Z')
  await typeStake('100')
  expect(screen.getByText(en.slip.started)).toBeTruthy()
  expect(button(en.slip.place)).toBeDisabled()
  await press(`${en.slip.remove}: Slovan – Košice`)
  expect(screen.getByText(en.slip.empty)).toBeTruthy()
})

describe('editing a ticket', () => {
  const item = { matchId: 'm1', home: 'Slovan', away: 'Košice', sport: 'hockey' as const, startsAt: '2030-01-01T00:00:00Z', pick: 'home' as const, odds: 2 }
  async function openEdit() {
    await open()
    await act(async () => useSlip.getState().startEdit('old', [item], 300))
  }

  test('saves over the old ticket, whose stake can be used again', async () => {
    await openEdit()
    await typeStake('1300') // 1000 left and 300 on the old ticket
    await screen.findByText(`${en.slip.max} (1,300)`)
    reply('new')
    await press(en.slip.save)
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/bets'))
    expect(rpc).toHaveBeenCalledWith('replace_ticket', { p_ticket: 'old', p_ref: expect.any(String), p_stake: 1300, p_selections: [{ match_id: 'm1', pick: 'home', odds: 2 }] })
    expect(useSlip.getState().editing).toBeNull()
    expect(useSlip.getState().items).toHaveLength(1) // the unfinished slip is back
  })

  test('discarding sends nothing', async () => {
    await openEdit()
    await press(en.slip.stopEdit)
    expect(useSlip.getState().editing).toBeNull()
    expect(mockDismissTo).toHaveBeenCalledWith('/bets')
    expect(rpc).not.toHaveBeenCalled()
  })

  test('a ticket whose first match has started says so and stays open', async () => {
    await openEdit()
    reply(null, { message: 'ticket_locked', code: 'P0001' })
    await press(en.slip.save)
    expect(await screen.findByText(en.errors.ticket_locked)).toBeTruthy()
    expect(useSlip.getState().editing).not.toBeNull()
  })

  test('a new bet with a lost reply is not mistaken for the edit', async () => {
    await open()
    await typeStake('100')
    offline()
    await press(en.slip.place)
    await screen.findByText(en.errors.network)
    earlierTicket = { id: 't-first' } // it did go through
    await act(async () => useSlip.getState().startEdit('old', [item], 300))
    reply('new')
    await press(en.slip.save)
    await waitFor(() => expect(mockDismissTo).toHaveBeenCalledWith('/bets'))
    expect(rpc).toHaveBeenLastCalledWith('replace_ticket', expect.anything())
    // Back on the unfinished slip, the first bet is found instead of placed again.
    await press(en.slip.place)
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith('/ticket/t-first'))
    expect(rpc).toHaveBeenCalledTimes(2)
  })
})
