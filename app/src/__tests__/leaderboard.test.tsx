import { fireEvent, render, screen } from '@testing-library/react-native'
import { LeaderboardRow, RoundStatus } from '@/components/LeaderboardRow'
import { setLanguage } from '@/i18n'
import en from '@/i18n/locales/en.json'
import { daysLeft } from '@/lib/round'

const row = { user_id: 'p', name: 'Peter', avatar_path: null, total_score: 1410, round_balance: 1320, rank: 2 }
afterEach(() => setLanguage('en'))

test('a row shows rank, name, total and this round, and opens the player', async () => {
  const open = jest.fn()
  await render(<LeaderboardRow row={row} me={false} onPress={open} />)
  for (const text of ['2', 'Peter', '1,410', '1,320']) expect(screen.getByText(text)).toBeTruthy()
  await fireEvent.press(screen.getByRole('button'))
  expect(open).toHaveBeenCalled()
})

test('my own row is marked for screen readers too', async () => {
  await render(<LeaderboardRow row={row} me onPress={() => {}} />)
  expect(screen.getByRole('button')).toBeSelected()
})

// The round ends at local midnight in Bratislava, so days are counted by that calendar.
test.each([
  ['2026-12-10T12:00:00Z', 4], ['2026-12-13T12:00:00Z', 1], ['2026-12-12T23:30:00Z', 1], ['2026-12-12T22:30:00Z', 2],
])('at %s there are %i days left', (now, days) => expect(daysLeft('2026-12-13T23:00:00Z', new Date(now).getTime())).toBe(days))

test.each([[1, 'Kolo končí o 1 deň'], [3, 'Kolo končí o 3 dni'], [5, 'Kolo končí o 5 dní']])('%i days in Slovak', async (days, text) => {
  await setLanguage('sk')
  const now = new Date('2026-12-13T12:00:00Z').getTime() - (days - 1) * 86_400_000
  await render(<RoundStatus current={{ id: 1, number: 1, starts_at: '', ends_at: '2026-12-13T23:00:00Z', closed_at: null }} finishing={[]} now={now} />)
  expect(screen.getByText(text)).toBeTruthy()
})

test('the practice round says that it does not count', async () => {
  const round = (number: number) => ({ id: number, number, starts_at: '', ends_at: '2026-12-06T23:00:00Z', closed_at: null })
  const now = Date.parse('2026-12-05T12:00:00Z')
  const view = await render(<RoundStatus current={round(0)} finishing={[]} now={now} />)
  expect(screen.getByText(en.leaderboard.practice)).toBeTruthy()
  expect(screen.queryByText(en.leaderboard.rule)).toBeNull()
  await view.rerender(<RoundStatus current={round(1)} finishing={[round(0)]} now={now} />)
  expect(screen.queryByText(en.leaderboard.practice)).toBeNull()
  expect(screen.getByText(en.leaderboard.rule)).toBeTruthy()
  expect(screen.queryByText(/Round 0/)).toBeNull()
})
