import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { nhlResult } from '../functions/_shared/feeds/nhl.ts'
import { createOddsPapi } from '../functions/_shared/feeds/oddspapi.ts'

const load = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), 'utf8'))

function oddsPapi(body: unknown, status = 200) {
  const urls: URL[] = []
  const fetchFn = async (url: string | URL | Request) => {
    urls.push(new URL(String(url)))
    return new Response(JSON.stringify(body), { status })
  }
  return { feed: createOddsPapi({ apiKey: 'SECRET-KEY', fetchFn: fetchFn as typeof fetch }), urls }
}

test('hockey odds use the regulation-time market', async () => {
  const { feed, urls } = oddsPapi(load('odds-hockey'))
  const rows = await feed.odds([234, 236, 237, 256].map((id) => ({ id, sport: 'hockey' })))
  expect(rows.find((r) => r.matchId === 'id1500023672709978')).toEqual({
    matchId: 'id1500023672709978', leagueId: 236, homeTeamId: 3926, awayTeamId: 3933,
    startsAt: '2026-12-04T17:00:00.000Z', odds: { home: 1.877, draw: 4.01, away: 3.09 },
  })
  expect(new Set(rows.map((r) => r.leagueId))).toEqual(new Set([234, 236, 237, 256]))
  expect(urls).toHaveLength(1)
  expect(urls[0].pathname).toBe('/v4/odds-by-tournaments')
  expect(urls[0].searchParams.get('tournamentIds')).toBe('234,236,237,256')
  expect(urls[0].searchParams.get('bookmaker')).toBe('pinnacle')
})

test('football odds use the full-time market, with home, draw and away in the right place', async () => {
  const rows = await oddsPapi(load('odds-football')).feed.odds([{ id: 45, sport: 'football' }])
  const row = rows.find((r) => r.matchId === 'id1000004572345614')!
  expect(row.odds).toEqual({ home: 4.44, draw: 4.21, away: 1.751 })
})

test('one request may mix sports, and leagues that were not asked for are ignored', async () => {
  const { feed, urls } = oddsPapi([...load('odds-hockey'), ...load('odds-football')])
  const rows = await feed.odds([{ id: 236, sport: 'hockey' }, { id: 45, sport: 'football' }])
  expect(new Set(rows.map((r) => r.leagueId))).toEqual(new Set([236, 45]))
  expect(rows.find((r) => r.matchId === 'id1500023672709978')!.odds).toEqual({ home: 1.877, draw: 4.01, away: 3.09 })
  expect(rows.find((r) => r.matchId === 'id1000004572345614')!.odds).toEqual({ home: 4.44, draw: 4.21, away: 1.751 })
  expect(urls).toHaveLength(1)
})

test('unusable rows are dropped without losing the others', async () => {
  const good = load('odds-football')[0]
  const broken = (change: (row: any) => void) => {
    const row = structuredClone(good)
    change(row)
    return row
  }
  const price = (row: any) => row.bookmakerOdds.pinnacle.markets['101'].outcomes['102'].players['0']
  const rows = await oddsPapi([
    broken((r) => delete r.bookmakerOdds.pinnacle.markets['101']),
    broken((r) => (price(r).active = false)),
    broken((r) => (price(r).price = 1)),
    broken((r) => (price(r).price = null)),
    broken((r) => (r.bookmakerOdds.pinnacle.suspended = true)),
    broken((r) => (r.bookmakerOdds.pinnacle.markets['101'].marketActive = false)),
    broken((r) => delete r.bookmakerOdds),
    broken((r) => delete r.startTime),
    null,
    good,
  ]).feed.odds([{ id: 23, sport: 'football' }])
  expect(rows.map((r) => r.matchId)).toEqual([good.fixtureId])
})

test('fixtures give names, start and status', async () => {
  const { feed } = oddsPapi(load('fixtures-sk-hockey'))
  const rows = await feed.fixtures(236, '2026-11-28', '2026-12-04')
  expect(rows.find((r) => r.matchId === 'id1500023672709962')).toEqual({
    matchId: 'id1500023672709962', leagueId: 236, startsAt: '2026-11-29T14:30:00.000Z', status: 'finished',
    home: { id: 3933, name: 'HK Dukla Trencin' }, away: { id: 25008, name: 'HC 05 Banska Bystrica' },
  })
  expect(rows.filter((r) => r.status === 'cancelled')).toHaveLength(1)
  const upcoming = await oddsPapi(load('fixtures-nhl-upcoming')).feed.fixtures(234, 'a', 'b')
  expect(upcoming[0].status).toBe('scheduled')
})

test.each([
  ['fb', { kind: 'final', home: 3, away: 0 }],
  ['ot', { kind: 'final', home: 4, away: 4 }],
  ['so', { kind: 'final', home: 2, away: 2 }],
  ['live', { kind: 'not_finished' }],
])('score of the recorded %s match', async (name, expected) => {
  expect(await oddsPapi(load(`scores-${name}`)).feed.result('hockey', 'x')).toEqual(expected)
})

test('a match without any score yet is not finished', async () => {
  expect(await oddsPapi({ fixtureId: 'x', scores: null }).feed.result('hockey', 'x')).toEqual({ kind: 'not_finished' })
})

test('errors never contain the API key', async () => {
  const failures = [
    oddsPapi({ error: 'bad key SECRET-KEY' }, 401).feed,
    createOddsPapi({ apiKey: 'SECRET-KEY', fetchFn: async (u) => { throw new Error(`cannot reach ${u}`) } }),
    oddsPapi({ not: 'a list' }).feed,
  ]
  for (const feed of failures) {
    const error = await feed.odds([{ id: 1, sport: 'hockey' }]).then(() => null, (e: Error) => e)
    expect(error).toBeInstanceOf(Error)
    expect(`${error!.message} ${error!.stack} ${error!.cause}`).not.toContain('SECRET-KEY')
  }
})

function nhl(startsAt: string, home: string, away: string) {
  const urls: string[] = []
  const fetchFn = async (url: any) => {
    urls.push(String(url))
    const date = String(url).slice(-10)
    try { return new Response(JSON.stringify(load(`nhl-${date}`))) } catch { return new Response('{"games":[]}') }
  }
  return nhlResult(home, away, startsAt, fetchFn as typeof fetch).then((result) => ({ result, urls }))
}

test('NHL regulation result, looked up on the US Eastern date', async () => {
  const { result, urls } = await nhl('2026-12-04T00:00:00Z', 'Toronto Maple Leafs', 'Florida Panthers')
  expect(urls).toEqual(['https://api-web.nhle.com/v1/score/2026-12-03'])
  expect(result).toEqual({ kind: 'final', home: 1, away: 2 })
})

test('NHL overtime and shootout wins are regulation draws', async () => {
  expect((await nhl('2026-12-02T01:00:00Z', 'Edmonton Oilers', 'Buffalo Sabres')).result).toEqual({ kind: 'final', home: 2, away: 2 })
  expect((await nhl('2026-12-02T03:00:00Z', 'Anaheim Ducks', 'Minnesota Wild')).result).toEqual({ kind: 'final', home: 4, away: 4 })
})

test('NHL unknown match and live match', async () => {
  expect((await nhl('2026-12-02T01:00:00Z', 'Buffalo Sabres', 'Edmonton Oilers')).result).toEqual({ kind: 'not_found' })
  const live = { games: [{ gameState: 'LIVE', homeTeam: { name: { default: 'Oilers' }, score: 1 }, awayTeam: { name: { default: 'Sabres' }, score: 0 } }] }
  const result = await nhlResult('Edmonton Oilers', 'Buffalo Sabres', '2026-12-02T01:00:00Z',
    (async () => new Response(JSON.stringify(live))) as typeof fetch)
  expect(result).toEqual({ kind: 'not_finished' })
})
