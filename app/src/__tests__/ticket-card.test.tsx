import { render, screen } from '@testing-library/react-native'
import { TicketCard } from '@/components/TicketCard'
import en from '@/i18n/locales/en.json'
import type { Ticket } from '@/lib/api'

const ticket = (over: Partial<Ticket> = {}): Ticket => ({
  id: 't', stake: 100, total_odds: 7.0686, potential_payout: 706, payout: 0, status: 'pending', created_at: '2026-12-04T10:00:00Z', settled_at: null,
  ticket_selections: [
    { match_id: 'a', pick: 'home', odds: 1.87, result: 'won', matches: { home_name: 'Slovan', away_name: 'Košice', starts_at: '2026-12-04T17:00:00Z', home_score: 3, away_score: 1, leagues: { code: 'sk_hockey', sport: 'hockey' } } },
    { match_id: 'b', pick: 'draw', odds: 3.78, result: 'pending', matches: { home_name: 'Inter', away_name: 'Como', starts_at: '2026-12-05T17:00:00Z', home_score: null, away_score: null, leagues: { code: 'it_football', sport: 'football' } } },
  ],
  ...over,
})

test('a pending ticket shows stake, odds, possible payout and each match', async () => {
  await render(<TicketCard ticket={ticket()} />)
  for (const text of ['Slovan – Košice', 'Inter – Como', '100', '7.07', '706', en.slip.payout]) expect(screen.getByText(text)).toBeTruthy()
  expect(screen.getByText('Score 3:1')).toBeTruthy()
  expect(screen.getAllByText(en.status.pending)).toHaveLength(2) // the ticket and one match
  expect(screen.getByText(en.status.won)).toBeTruthy()
})

test.each([['won', 706], ['lost', 0], ['refunded', 100]] as const)('a %s ticket says so in words and shows what was paid', async (status, payout) => {
  await render(<TicketCard ticket={ticket({ status, payout, settled_at: '2026-12-05T20:00:00Z', ticket_selections: [] })} />)
  expect(screen.getByText(en.status[status])).toBeTruthy()
  expect(screen.getByText(en.ticket.paidOut)).toBeTruthy()
  expect(screen.getByTestId('payout')).toHaveTextContent(String(payout))
})
