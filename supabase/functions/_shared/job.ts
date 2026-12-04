import { canSpend, type Purpose, type Usage } from './budget.ts'
import type { nhlResult } from './feeds/nhl.ts'
import { type Feed, type FixtureRow, type League, MAX_LEAGUES, type OddsRow, type ResultAnswer, type Sport } from './feeds/types.ts'
import { type PushResult, type PushSender, pushText, type TicketStatus } from './push.ts'

export interface DueMatch {
  id: string
  leagueId: number
  sport: Sport
  homeName: string
  awayName: string
  startsAt: Date
  attempts: number
}

export interface ClaimedPush {
  ticketId: string
  token: string
  lang: string
  status: TicketStatus
  stake: number
  payout: number
}

export interface JobDb {
  ensureRound(): Promise<void>
  usage(): Promise<Usage>
  logRequest(purpose: Purpose, endpoint: string, ok: boolean): Promise<void>
  requestsSince(since: Date): Promise<{ endpoint: string; ok: boolean }[]>
  leagues(): Promise<League[]>
  applyOdds(rows: OddsRow[]): Promise<void>
  /** Stores team names, voids cancelled matches and moves rescheduled ones. */
  applyFixtures(sport: Sport, rows: FixtureRow[]): Promise<void>
  leaguesMissingNames(): Promise<number[]>
  /** Matches with a pending bet whose result should be asked for now. */
  dueMatches(now: Date, limit: number): Promise<DueMatch[]>
  recordAttempt(matchId: string, nextCheckAt: Date): Promise<void>
  settle(matchId: string, home: number, away: number): Promise<void>
  voidMatch(matchId: string): Promise<void>
  closeRounds(): Promise<number>
  claimPushes(limit: number): Promise<ClaimedPush[]>
  finishPush(ticketId: string, token: string, result: PushResult): Promise<void>
}

export interface JobDeps {
  db: JobDb
  feed: Feed
  nhl: typeof nhlResult
  /** Null until Firebase is set up. */
  push: PushSender | null
  now: Date
  /** Waits between requests to the odds feed. */
  pause: () => Promise<void>
}

export interface JobReport {
  settled: number
  closedRounds: number
  pushes: number
  errors: string[]
}

const NHL = 234
const MINUTE = 60_000
const HOUR = 60 * MINUTE
const MATCHES_PER_RUN = 15
const PUSHES_PER_RUN = 100

/** Hours to wait after each attempt that brought no result. The last one repeats. */
const RETRY_HOURS = [1, 3, 12, 24]

/** Minutes after local midnight. Hockey odds appear late, so the afternoon one is guaranteed. */
const SLOTS: { minute: number; purpose: Purpose }[] = [
  { minute: 8 * 60, purpose: 'odds_optional' },
  { minute: 15 * 60 + 30, purpose: 'odds_reserved' },
]

export async function runJob(deps: JobDeps): Promise<JobReport> {
  const report: JobReport = { settled: 0, closedRounds: 0, pushes: 0, errors: [] }
  const stage = async (name: string, work: () => Promise<void>) => {
    try {
      await work()
    } catch (error) {
      report.errors.push(`${name}: ${message(error)}`)
    }
  }
  await stage('round', () => deps.db.ensureRound())
  await stage('odds', () => refreshOdds(deps, report))
  await stage('names', () => fillNames(deps))
  await stage('results', () => fetchResults(deps, report))
  await stage('closing', async () => {
    report.closedRounds = await deps.db.closeRounds()
  })
  await stage('pushes', () => sendPushes(deps, report))
  return report
}

/** Makes one counted request, or returns null if the limit does not allow it. */
async function spend<T>(deps: JobDeps, purpose: Purpose, endpoint: string, request: () => Promise<T>): Promise<T | null> {
  if (!canSpend(purpose, await deps.db.usage(), 1)) return null
  let result: T
  try {
    result = await request()
  } catch (error) {
    await deps.db.logRequest(purpose, endpoint, false)
    await deps.pause()
    throw error
  }
  await deps.db.logRequest(purpose, endpoint, true)
  await deps.pause()
  return result
}

async function refreshOdds(deps: JobDeps, report: JobReport) {
  const { db, feed, now } = deps
  const slot = currentSlot(now)
  const earlier = await db.requestsSince(slot.startedAt)
  const leagues = await db.leagues()

  for (let i = 0; i < leagues.length; i += MAX_LEAGUES) {
    const group = leagues.slice(i, i + MAX_LEAGUES)
    const endpoint = `odds:${group.map((l) => l.id).join(',')}`
    const tries = earlier.filter((r) => r.endpoint === endpoint)
    if (tries.some((r) => r.ok) || tries.length >= 2) continue
    // A retry must not eat into the reserved requests.
    const purpose = tries.length === 0 ? slot.purpose : 'odds_optional'
    try {
      const rows = await spend(deps, purpose, endpoint, () => feed.odds(group))
      if (rows) await db.applyOdds(rows)
    } catch (error) {
      report.errors.push(`${endpoint}: ${message(error)}`)
    }
  }
}

async function fillNames(deps: JobDeps) {
  const { db, feed, now } = deps
  const missing = await db.leaguesMissingNames()
  if (missing.length === 0) return
  const today = await db.requestsSince(new Date(now.getTime() - 24 * HOUR))
  const leagues = await db.leagues()
  for (const id of missing) {
    const sport = leagues.find((l) => l.id === id)?.sport
    const endpoint = `names:${id}`
    if (!sport || today.some((r) => r.endpoint === endpoint)) continue
    const rows = await spend(deps, 'fixtures', endpoint, () => feed.fixtures(id, day(now, 0), day(now, 10)))
    if (rows) await db.applyFixtures(sport, rows)
  }
}

async function fetchResults(deps: JobDeps, report: JobReport) {
  for (const match of await deps.db.dueMatches(deps.now, MATCHES_PER_RUN)) {
    try {
      if (await fetchResult(deps, match)) report.settled++
    } catch (error) {
      report.errors.push(`result ${match.id}: ${message(error)}`)
    }
  }
}

async function fetchResult(deps: JobDeps, match: DueMatch): Promise<boolean> {
  const { db, feed, now } = deps
  const waitHours = RETRY_HOURS[Math.min(match.attempts, RETRY_HOURS.length - 1)]
  const tryLater = () => db.recordAttempt(match.id, new Date(now.getTime() + waitHours * HOUR))

  let answer: ResultAnswer | { kind: 'not_found' } | null
  try {
    answer =
      match.leagueId === NHL && match.attempts < 3
        ? await deps.nhl(match.homeName, match.awayName, match.startsAt.toISOString())
        : await spend(deps, 'result', `result:${match.id}`, () => feed.result(match.sport, match.id))
  } catch (error) {
    await tryLater()
    throw error
  }
  // Over the limit: the match stays due and is asked for as soon as there is room.
  if (answer === null) return false

  if (answer.kind === 'final') {
    await db.settle(match.id, answer.home, answer.away)
    return true
  }
  await tryLater()
  if (now.getTime() - match.startsAt.getTime() >= 24 * HOUR) await checkPostponed(deps, match)
  return false
}

/** Only an explicit answer from the feed may void a match. Missing data never does. */
async function checkPostponed(deps: JobDeps, match: DueMatch) {
  const { db, feed, now } = deps
  const rows = await spend(deps, 'fixtures', `postponed:${match.id}`, () =>
    feed.fixtures(match.leagueId, day(match.startsAt, -1), day(match.startsAt, 21)))
  const fixture = rows?.find((r) => r.matchId === match.id)
  if (!fixture) return
  await db.applyFixtures(match.sport, [fixture])
  const unmoved = Date.parse(fixture.startsAt) === match.startsAt.getTime()
  if (fixture.status === 'scheduled' && unmoved && now.getTime() - match.startsAt.getTime() > 48 * HOUR) {
    await db.voidMatch(match.id)
  }
}

async function sendPushes(deps: JobDeps, report: JobReport) {
  const { db, push } = deps
  if (!push) return
  await Promise.all(
    (await db.claimPushes(PUSHES_PER_RUN)).map(async (p) => {
      const result = await push
        .send(p.token, pushText(p.lang, p.status, p.stake, p.payout), p.ticketId)
        .catch((): PushResult => 'retry')
      await db.finishPush(p.ticketId, p.token, result)
      if (result === 'sent') report.pushes++
    }),
  )
}

/** The latest odds slot that has begun, in Bratislava time. */
function currentSlot(now: Date): { startedAt: Date; purpose: Purpose } {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bratislava', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).format(now).split(':').map(Number)
  const local = hour * 60 + minute
  const slot = SLOTS.findLast((s) => s.minute <= local)
  const last = slot ?? SLOTS[SLOTS.length - 1]
  const minutesAgo = slot ? local - slot.minute : local + 24 * 60 - last.minute
  return { startedAt: new Date(Math.floor(now.getTime() / MINUTE) * MINUTE - minutesAgo * MINUTE), purpose: last.purpose }
}

const day = (from: Date, offset: number) => new Date(from.getTime() + offset * 24 * HOUR).toISOString().slice(0, 10)
const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
