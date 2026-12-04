import { QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react-native'
import Matches from '@/app/(tabs)/index'
import en from '@/i18n/locales/en.json'
import { queryClient } from '@/lib/query'
import { useSlip } from '@/lib/slip'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
const mockMatches = [['nhl', 'hockey', 'Rangers'], ['sk_hockey', 'hockey', 'Slovan'], ['ucl', 'football', 'Arsenal']].map(([league, sport, home]) => ({
  id: home, home, away: 'Guests', sport, league, startsAt: '2030-01-01T00:00:00Z', odds: { home: 2, draw: 3, away: 4 }, oddsUpdatedAt: '2026-12-04T00:00:00Z',
}))
jest.mock('@/lib/api', () => ({ useMatches: () => ({ data: mockMatches }), useMyBalance: () => 1000, refreshPoints: jest.fn() }))

const shown = () => mockMatches.map((m) => m.home).filter((home) => screen.queryByText(`${home} – Guests`))
const tab = (name: string) => screen.getByRole('tab', { name })
const open = () => render(<QueryClientProvider client={queryClient}><Matches /></QueryClientProvider>)
beforeEach(() => useSlip.getState().clear())

test('a sport offers its leagues, and a league shows only its matches', async () => {
  await open()
  expect(shown()).toEqual(['Rangers', 'Slovan', 'Arsenal'])
  await fireEvent.press(tab(en.matches.hockey))
  expect(shown()).toEqual(['Rangers', 'Slovan'])
  expect(screen.queryByRole('tab', { name: en.leagues.ucl })).toBeNull()
  await fireEvent.press(tab(en.leagues.nhl))
  expect(shown()).toEqual(['Rangers'])
  await fireEvent.press(tab(en.matches.allLeagues))
  expect(shown()).toEqual(['Rangers', 'Slovan'])
})

test('changing the sport forgets the league', async () => {
  await open()
  await fireEvent.press(tab(en.leagues.nhl))
  await fireEvent.press(tab(en.matches.football))
  expect(shown()).toEqual(['Arsenal'])
  await fireEvent.press(tab(en.matches.all))
  expect(shown()).toEqual(['Rangers', 'Slovan', 'Arsenal'])
})

test('a ticket being edited stays reachable even with no picks left', async () => {
  useSlip.getState().startEdit('t1', [], 100)
  await open()
  expect(screen.getByText(en.slip.editTitle)).toBeTruthy()
})
