export type Sport = 'hockey' | 'football'

export interface OddsRow {
  matchId: string
  leagueId: number
  homeTeamId: number
  awayTeamId: number
  startsAt: string
  odds: { home: number; draw: number; away: number }
}

export interface FixtureRow {
  matchId: string
  leagueId: number
  startsAt: string
  status: 'scheduled' | 'finished' | 'cancelled'
  home: { id: number; name: string }
  away: { id: number; name: string }
}

/** Scores are always regulation time. */
export type ResultAnswer = { kind: 'final'; home: number; away: number } | { kind: 'not_finished' }

/** Each method call is exactly one request. Replace this to change provider. */
export interface Feed {
  odds(sport: Sport, leagueIds: number[]): Promise<OddsRow[]>
  fixtures(leagueId: number, from: string, to: string): Promise<FixtureRow[]>
  result(sport: Sport, matchId: string): Promise<ResultAnswer>
}
