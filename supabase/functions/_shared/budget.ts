/** Requests made in the last 31 days. `extras` is everything but the reserved odds refresh. */
export interface Usage {
  total: number
  extras: number
}

export type Purpose = 'odds_reserved' | 'odds_optional' | 'result' | 'fixtures'

/** The plan allows 250 a month. The rest is a safety margin. */
const LIMIT = 245
/** One odds refresh a day for 31 days, two requests each: enough for ten leagues. */
const RESERVED = 62
/** Kept free for results before spending on a second odds refresh. */
const RESULTS_FIRST = 20

export function canSpend(purpose: Purpose, usage: Usage, count: number): boolean {
  if (usage.total + count > LIMIT) return false
  if (purpose === 'odds_reserved') return true
  const room = LIMIT - RESERVED - (purpose === 'odds_optional' ? RESULTS_FIRST : 0)
  return usage.extras + count <= room
}
