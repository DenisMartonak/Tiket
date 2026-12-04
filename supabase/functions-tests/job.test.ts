import { beforeEach, describe, expect, test } from 'vitest'
import { type DueMatch, type JobDb, runJob } from '../functions/_shared/job.ts'
import type { Feed, FixtureRow, OddsRow, ResultAnswer, Sport } from '../functions/_shared/feeds/types.ts'

const HOUR = 3_600_000
const at = (iso: string) => new Date(iso)
const MORNING = at('2026-12-07T07:05:00Z') // 08:05 in Bratislava
const AFTERNOON = at('2026-12-07T14:35:00Z') // 15:35

let now: Date
let calls: string[]
let log: { purpose: string; endpoint: string; ok: boolean; createdAt: Date }[]
let done: string[]
let due: DueMatch[]
let missingNames: number[]
let attempts: { id: string; next: Date }[]
let used: { total: number; extras: number }
let feedBehaviour: { odds: () => OddsRow[]; fixtures: () => FixtureRow[]; result: () => ResultAnswer }
let leagues: { id: number; sport: Sport }[]
let nhlAnswer: () => ResultAnswer | { kind: 'not_found' }
let pushes: string[]

const db: JobDb = {
  ensureRound: async () => void done.push('round'),
  usage: async () => used,
  logRequest: async (purpose, endpoint, ok) => void log.push({ purpose, endpoint, ok, createdAt: now }),
  requestsSince: async (since) => log.filter((r) => r.createdAt >= since),
  leagues: async () => leagues,
  applyOdds: async (rows) => void done.push(`odds ${rows.length}`),
  applyFixtures: async (sport, rows) => void done.push(`fixtures ${sport} ${rows.map((r) => r.status).join()}`),
  leaguesMissingNames: async () => missingNames,
  dueMatches: async () => due,
  recordAttempt: async (id, next) => void attempts.push({ id, next }),
  settle: async (id, h, a) => void done.push(`settle ${id} ${h}-${a}`),
  voidMatch: async (id) => void done.push(`void ${id}`),
  closeRounds: async () => (done.push('close'), 0),
  claimPushes: async () => [{ ticketId: 't1', token: 'phone', lang: 'sk', status: 'won', stake: 100, payout: 187 }],
  finishPush: async (_t, _k, result) => void pushes.push(result),
}
const feed: Feed = {
  odds: async (group) => (calls.push(`odds ${group.map((l) => l.id).join()}`), feedBehaviour.odds()),
  fixtures: async (league) => (calls.push(`fixtures ${league}`), feedBehaviour.fixtures()),
  result: async (_s, id) => (calls.push(`result ${id}`), feedBehaviour.result()),
}
const run = (when: Date, push: any = null) => {
  now = when
  return runJob({ db, feed, push, now, pause: async () => {}, nhl: async () => (calls.push('nhl'), nhlAnswer()) })
}
const match = (over: Partial<DueMatch> = {}): DueMatch => ({
  id: 'm1', leagueId: 236, sport: 'hockey', homeName: 'H', awayName: 'A', startsAt: new Date(MORNING.getTime() - 3 * HOUR), attempts: 0, ...over,
})
const fixture = (over: Partial<FixtureRow> = {}): FixtureRow => ({
  matchId: 'm1', leagueId: 236, startsAt: due[0]?.startsAt.toISOString() ?? '', status: 'scheduled',
  home: { id: 1, name: 'H' }, away: { id: 2, name: 'A' }, ...over,
})
const oddsAlreadyDone = () => {
  for (const ids of ['236,237,234,211,172', '17,23,8,35,7']) log.push({ purpose: 'odds_optional', endpoint: `odds:${ids}`, ok: true, createdAt: MORNING })
}

beforeEach(() => {
  calls = []; log = []; done = []; due = []; missingNames = []; attempts = []; pushes = []
  leagues = [236, 237, 234, 211, 172, 17, 23, 8, 35, 7].map((id, i) => ({ id, sport: i < 3 ? 'hockey' : 'football' }))
  used = { total: 0, extras: 0 }
  feedBehaviour = { odds: () => [], fixtures: () => [], result: () => ({ kind: 'not_finished' }) }
  nhlAnswer = () => ({ kind: 'not_found' })
})

describe('odds', () => {
  test('each slot runs once, with at most five leagues in a request', async () => {
    await run(MORNING)
    await run(new Date(MORNING.getTime() + HOUR))
    expect(calls).toEqual(['odds 236,237,234,211,172', 'odds 17,23,8,35,7'])
    expect(log.map((r) => r.purpose)).toEqual(['odds_optional', 'odds_optional'])
    await run(AFTERNOON)
    expect(calls).toHaveLength(4)
    expect(log.slice(2).map((r) => r.purpose)).toEqual(['odds_reserved', 'odds_reserved'])
    await run(at('2026-12-08T05:00:00Z'))
    expect(calls).toHaveLength(4)
  })

  test('a failed refresh is retried once, then waits for the next slot', async () => {
    feedBehaviour.odds = () => { throw new Error('down') }
    const report = await run(AFTERNOON)
    expect(report.errors.join()).toContain('down')
    await run(new Date(AFTERNOON.getTime() + 10 * 60_000))
    await run(new Date(AFTERNOON.getTime() + 20 * 60_000))
    expect(calls.filter((c) => c.startsWith('odds 236'))).toHaveLength(2)
    expect(log.map((r) => r.purpose)).toEqual(['odds_reserved', 'odds_reserved', 'odds_optional', 'odds_optional'])
    expect(log.every((r) => !r.ok)).toBe(true)
  })

  test('the morning refresh is skipped when results need the room, the afternoon one is not', async () => {
    used = { total: 200, extras: 170 }
    await run(MORNING)
    expect(calls).toEqual([])
    await run(AFTERNOON)
    expect(calls).toHaveLength(2)
  })
})

describe('team names', () => {
  test('a league with unnamed matches is looked up at most once a day', async () => {
    oddsAlreadyDone()
    missingNames = [236]
    await run(MORNING)
    await run(new Date(MORNING.getTime() + 2 * HOUR))
    expect(calls).toEqual(['fixtures 236'])
    expect(done).toContain('fixtures hockey ')
  })
})

describe('results', () => {
  beforeEach(oddsAlreadyDone)

  test('a final score settles the match', async () => {
    due = [match()]
    feedBehaviour.result = () => ({ kind: 'final', home: 2, away: 1 })
    await run(MORNING)
    expect(done).toContain('settle m1 2-1')
    expect(attempts).toEqual([])
  })

  test.each([[0, 1], [1, 3], [2, 12], [3, 24], [9, 24]])('attempt %i without a result waits %i hours', async (n, hours) => {
    due = [match({ attempts: n })]
    await run(MORNING)
    expect(attempts).toEqual([{ id: 'm1', next: new Date(MORNING.getTime() + hours * HOUR) }])
  })

  test('an error also waits, and does not stop other matches', async () => {
    due = [match(), match({ id: 'm2' })]
    let first = true
    feedBehaviour.result = () => {
      if (first) { first = false; throw new Error('down') }
      return { kind: 'final', home: 0, away: 0 }
    }
    await run(MORNING)
    expect(attempts.map((a) => a.id)).toEqual(['m1'])
    expect(done).toContain('settle m2 0-0')
  })

  test('when the limit is reached nothing is asked, counted as an attempt or voided', async () => {
    used = { total: 245, extras: 183 }
    due = [match({ startsAt: new Date(MORNING.getTime() - 100 * HOUR) })]
    await run(MORNING)
    expect(calls).toEqual([])
    expect(attempts).toEqual([])
    expect(done.filter((d) => d.startsWith('void'))).toEqual([])
  })

  const late = (hours: number) => (due = [match({ attempts: 4, startsAt: new Date(MORNING.getTime() - hours * HOUR) })])

  test('before 24 hours there is no fixture lookup', async () => {
    late(23)
    await run(MORNING)
    expect(calls).toEqual(['result m1'])
  })

  test('from 24 hours the fixture is looked up and cancellations or new dates applied', async () => {
    late(25)
    feedBehaviour.fixtures = () => [fixture({ status: 'cancelled' })]
    await run(MORNING)
    expect(calls).toEqual(['result m1', 'fixtures 236'])
    expect(done).toContain('fixtures hockey cancelled')
    expect(done).not.toContain('void m1')
  })

  test('still unplayed after 48 hours is void', async () => {
    late(49)
    feedBehaviour.fixtures = () => [fixture()]
    await run(MORNING)
    expect(done).toContain('void m1')
  })

  test.each([
    ['moved to a later date', () => [fixture({ startsAt: at('2026-12-20T18:00:00Z').toISOString() })]],
    ['finished but without a score', () => [fixture({ status: 'finished' })]],
    ['missing from the feed', () => []],
    ['lookup failed', () => { throw new Error('down') }],
  ])('not voided by the 48 hour rule: %s', async (_name, fixtures) => {
    late(49)
    feedBehaviour.fixtures = fixtures
    await run(MORNING)
    expect(done).not.toContain('void m1')
  })
})

describe('NHL', () => {
  beforeEach(oddsAlreadyDone)

  test('uses the free feed and no counted requests', async () => {
    used = { total: 245, extras: 183 }
    due = [match({ leagueId: 234 })]
    nhlAnswer = () => ({ kind: 'final', home: 4, away: 4 })
    await run(MORNING)
    expect(calls).toEqual(['nhl'])
    expect(done).toContain('settle m1 4-4')
    expect(log).toHaveLength(2) // only the odds entries from the setup
  })

  test('falls back to the odds feed after three failed tries', async () => {
    due = [match({ leagueId: 234, attempts: 2 })]
    await run(MORNING)
    expect(calls).toEqual(['nhl'])
    due = [match({ leagueId: 234, attempts: 3 })]
    await run(MORNING)
    expect(calls).toEqual(['nhl', 'result m1'])
  })
})

describe('the rest', () => {
  test('a failing stage is reported and the later ones still run', async () => {
    const broken = { ...db, usage: async () => { throw new Error('db hiccup') } }
    const report = await runJob({ db: broken, feed, push: { send: async () => 'sent' }, now: MORNING, pause: async () => {}, nhl: async () => ({ kind: 'not_found' }) })
    expect(report.errors.join()).toContain('db hiccup')
    expect(done).toEqual(['round', 'close'])
    expect(pushes).toEqual(['sent'])
  })

  test('without Firebase nothing is claimed', async () => {
    await run(MORNING, null)
    expect(pushes).toEqual([])
  })

  test('a push that throws is retried', async () => {
    await run(MORNING, { send: async () => { throw new Error('x') } })
    expect(pushes).toEqual(['retry'])
  })
})
