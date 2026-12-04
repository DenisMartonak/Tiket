import type { Feed, FixtureRow, OddsRow, Sport } from './types.ts'

const BASE = 'https://api.oddspapi.io/v4'
const BOOKMAKER = 'pinnacle'

/** Three-way markets: full time for football, regulation time for hockey. */
const MARKETS: Record<Sport, { id: string; home: string; draw: string; away: string }> = {
  football: { id: '101', home: '101', draw: '102', away: '103' },
  hockey: { id: '153', home: '153', draw: '154', away: '155' },
}

interface Options {
  apiKey: string
  fetchFn?: typeof fetch
}

export function createOddsPapi({ apiKey, fetchFn = fetch }: Options): Feed {
  async function get(endpoint: string, params: Record<string, string>): Promise<any> {
    const url = new URL(`${BASE}/${endpoint}`)
    for (const [key, value] of Object.entries({ ...params, apiKey })) url.searchParams.set(key, value)
    // The URL holds the key, so original errors and response bodies are never passed on.
    let response: Response
    try {
      response = await fetchFn(url, { signal: AbortSignal.timeout(45_000) })
    } catch {
      throw new Error(`OddsPapi ${endpoint}: no response`)
    }
    if (!response.ok) throw new Error(`OddsPapi ${endpoint}: HTTP ${response.status}`)
    try {
      return await response.json()
    } catch {
      throw new Error(`OddsPapi ${endpoint}: unreadable response`)
    }
  }

  async function getList(endpoint: string, params: Record<string, string>): Promise<any[]> {
    const body = await get(endpoint, params)
    if (!Array.isArray(body)) throw new Error(`OddsPapi ${endpoint}: expected a list`)
    return body
  }

  return {
    async odds(leagues) {
      const rows = await getList('odds-by-tournaments', {
        bookmaker: BOOKMAKER,
        tournamentIds: leagues.map((l) => l.id).join(','),
        oddsFormat: 'decimal',
      })
      const sports = new Map(leagues.map((l) => [l.id, l.sport]))
      return rows
        .map((row) => {
          const sport = sports.get(row?.tournamentId)
          return sport ? parseOdds(sport, row) : null
        })
        .filter((row) => row !== null)
    },

    async fixtures(leagueId, from, to) {
      const rows = await getList('fixtures', { tournamentId: String(leagueId), from, to })
      return rows.map(parseFixture).filter((row) => row !== null)
    },

    async result(_sport, matchId) {
      const body = await get('scores', { fixtureId: matchId })
      // Present only once regulation is over, and excludes overtime in both sports.
      const score = body?.scores?.periods?.fulltime
      const home = score?.participant1Score
      const away = score?.participant2Score
      if (!Number.isInteger(home) || !Number.isInteger(away)) return { kind: 'not_finished' }
      return { kind: 'final', home, away }
    },
  }
}

function parseOdds(sport: Sport, row: any): OddsRow | null {
  const market = MARKETS[sport]
  const book = row?.bookmakerOdds?.[BOOKMAKER]
  const offer = book?.markets?.[market.id]
  if (!row?.fixtureId || !isDate(row.startTime) || row.statusId !== 0) return null
  if (!row.participant1Id || !row.participant2Id) return null
  if (!offer || book.suspended || book.bookmakerIsActive === false || offer.marketActive === false) return null

  const price = (outcome: string) => {
    const quote = offer.outcomes?.[outcome]?.players?.['0']
    return quote && quote.active !== false && typeof quote.price === 'number' && quote.price > 1 ? quote.price : null
  }
  const home = price(market.home)
  const draw = price(market.draw)
  const away = price(market.away)
  if (home === null || draw === null || away === null) return null

  return {
    matchId: row.fixtureId,
    leagueId: row.tournamentId,
    homeTeamId: row.participant1Id,
    awayTeamId: row.participant2Id,
    startsAt: row.startTime,
    odds: { home, draw, away },
  }
}

function parseFixture(row: any): FixtureRow | null {
  if (!row?.fixtureId || !isDate(row.startTime) || !row.participant1Name || !row.participant2Name) return null
  return {
    matchId: row.fixtureId,
    leagueId: row.tournamentId,
    startsAt: row.startTime,
    status: row.statusId === 2 ? 'finished' : row.statusId === 3 ? 'cancelled' : 'scheduled',
    home: { id: row.participant1Id, name: row.participant1Name },
    away: { id: row.participant2Id, name: row.participant2Name },
  }
}

const isDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
