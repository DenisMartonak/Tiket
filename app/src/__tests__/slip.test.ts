import { parseStake, type SlipMatch, useSlip } from '@/lib/slip'

const match = (id: string, odds: Partial<SlipMatch['odds']> = {}): SlipMatch => ({
  id, home: `H${id}`, away: `A${id}`, sport: 'hockey', startsAt: '2030-01-01T00:00:00Z', odds: { home: 1.87, draw: 3.78, away: 4, ...odds },
})
const slip = () => useSlip.getState()
beforeEach(() => slip().clear())

test('tapping adds, switches and removes a pick', () => {
  slip().toggle(match('1'), 'home')
  slip().toggle(match('1'), 'away')
  expect(slip().items.map((i) => [i.matchId, i.pick, i.odds])).toEqual([['1', 'away', 4]])
  slip().toggle(match('1'), 'away')
  expect(slip().items).toEqual([])
})

test('an eleventh match is refused, switching on a full slip is not', () => {
  for (let i = 1; i <= 10; i++) expect(slip().toggle(match(String(i)), 'home')).toBe(true)
  expect(slip().toggle(match('11'), 'home')).toBe(false)
  expect(slip().items).toHaveLength(10)
  expect(slip().toggle(match('3'), 'draw')).toBe(true)
})

test('payout is exact and rounds down like the server', () => {
  slip().toggle(match('1'), 'home')
  slip().toggle(match('2'), 'draw')
  expect(slip().payout(100)).toBe(706)
  expect(slip().totalOdds()).toBeCloseTo(7.0686, 10)
  slip().clear()
  slip().toggle(match('1', { home: 1.15 }), 'home')
  expect(slip().payout(100)).toBe(115)
})

test('ref stays for an unchanged slip and changes with anything that matters', () => {
  const refs = new Set([slip().ref])
  const changed = (action: () => void) => {
    action()
    expect(refs.has(slip().ref)).toBe(false)
    refs.add(slip().ref)
  }
  changed(() => slip().toggle(match('1'), 'home'))
  changed(() => slip().setStake('50'))
  const same = slip().ref
  slip().setStake('50')
  expect(slip().ref).toBe(same)
  changed(() => slip().applyNewOdds([{ match_id: '1', pick: 'home', odds: 1.9 }]))
  expect(slip().items[0].odds).toBe(1.9)
  changed(() => slip().toggle(match('2'), 'home'))
  changed(() => slip().remove('2'))
  changed(() => slip().clear())
  expect(slip().stake).toBe('')
})

test.each([
  ['100', 100], [' 100 ', 100], ['007', 7], ['12.5', null], ['12,5', null], ['1 000', null], ['-5', null], ['0', null], ['', null],
  ['1e3', null], ['٣', null], ['99999999999999999999', null],
])('stake %j is %s', (text, value) => expect(parseStake(text)).toBe(value))

describe('editing a placed ticket', () => {
  const item = (id: string) => ({ matchId: id, home: 'H', away: 'A', sport: 'hockey' as const, startsAt: '2030-01-01T00:00:00Z', pick: 'home' as const, odds: 2 })
  const ids = () => slip().items.map((i) => i.matchId)

  test('an unfinished slip is put aside and comes back', () => {
    slip().toggle(match('1'), 'home')
    slip().setStake('50')
    slip().startEdit('t1', [item('8')], 300)
    expect([ids(), slip().stake, slip().editing]).toEqual([['8'], '300', { ticketId: 't1', stake: 300 }])
    slip().startEdit('t2', [item('9')], 20) // straight to another ticket
    expect(ids()).toEqual(['9'])
    slip().stopEdit()
    expect([ids(), slip().stake, slip().editing]).toEqual([['1'], '50', null])
  })

  test('clearing forgets everything, including what was put aside', () => {
    slip().toggle(match('1'), 'home')
    slip().startEdit('t1', [item('8')], 300)
    slip().clear()
    slip().stopEdit()
    expect([ids(), slip().editing]).toEqual([[], null])
  })
})
