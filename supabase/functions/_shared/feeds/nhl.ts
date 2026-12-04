import type { ResultAnswer } from './types.ts'

/** The NHL's own score feed: free, no key, not counted against the OddsPapi limit. */
export async function nhlResult(
  homeName: string,
  awayName: string,
  startsAt: string,
  fetchFn: typeof fetch = fetch,
): Promise<ResultAnswer | { kind: 'not_found' }> {
  // The feed files games under the US Eastern date. The en-CA format is YYYY-MM-DD.
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date(startsAt))

  const response = await fetchFn(`https://api-web.nhle.com/v1/score/${date}`, { signal: AbortSignal.timeout(20_000) })
  if (!response.ok) throw new Error(`NHL score: HTTP ${response.status}`)
  const body = await response.json()

  const game = (body?.games ?? []).find(
    (g: any) => sameTeam(homeName, g?.homeTeam?.name?.default) && sameTeam(awayName, g?.awayTeam?.name?.default),
  )
  if (!game) return { kind: 'not_found' }
  if (game.gameState !== 'OFF' && game.gameState !== 'FINAL') return { kind: 'not_finished' }

  const home = game.homeTeam.score
  const away = game.awayTeam.score
  const period = game.gameOutcome?.lastPeriodType
  if (!Number.isInteger(home) || !Number.isInteger(away) || !period) return { kind: 'not_finished' }
  if (period === 'REG') return { kind: 'final', home, away }
  // Overtime and shootouts add exactly one goal to a regulation draw.
  const level = Math.min(home, away)
  return { kind: 'final', home: level, away: level }
}

/** "Toronto Maple Leafs" and "Maple Leafs". */
function sameTeam(fullName: string, clubName: unknown): boolean {
  if (typeof clubName !== 'string' || !clubName) return false
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
  return ` ${plain(fullName)}`.endsWith(` ${plain(clubName)}`)
}
