import { afterAll, expect, test } from 'vitest'
import { createJobDb } from '../functions/_shared/db.ts'
import type { Feed } from '../functions/_shared/feeds/types.ts'
import { runJob } from '../functions/_shared/job.ts'
import { admin, newUser } from './local'

const id = `test-${crypto.randomUUID()}`
const began = new Date().toISOString()
let userId: string | undefined
afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId)
  await admin.from('matches').delete().eq('id', id)
  await admin.from('teams').delete().gte('id', 900_000_000)
  await admin.from('feed_requests').delete().gte('created_at', began)
})

test('the whole path on the real database: odds, names, bet, result, payout', async () => {
  const startsAt = new Date(Date.now() + 3_600_000).toISOString()
  const teams = { home: { id: 900_000_001, name: 'Slovan' }, away: { id: 900_000_002, name: 'Košice' } }
  const feed: Feed = {
    odds: async (leagues) => leagues.some((l) => l.id === 236)
      ? [{ matchId: id, leagueId: 236, homeTeamId: teams.home.id, awayTeamId: teams.away.id, startsAt, odds: { home: 1.87, draw: 4, away: 3 } }]
      : [],
    fixtures: async () => [{ matchId: id, leagueId: 236, startsAt, status: 'scheduled', ...teams }],
    result: async () => ({ kind: 'final', home: 2, away: 1 }),
  }
  const db = createJobDb(admin as any)
  // Start from a clean slot, whatever ran on this database before.
  const deps = { feed, push: null, pause: async () => {}, nhl: async () => ({ kind: 'not_found' as const }) }
  const first = await runJob({ ...deps, now: new Date(), db: { ...db, requestsSince: async () => [] } })
  expect(first.errors).toEqual([])

  const user = await newUser('Integration')
  userId = user.id
  const bet = await user.client.rpc('place_bet', { p_ref: crypto.randomUUID(), p_stake: 100, p_selections: [{ match_id: id, pick: 'home', odds: 1.87 }] })
  expect(bet.error).toBeNull()

  const later = await runJob({ ...deps, now: new Date(Date.now() + 5 * 3_600_000), db: { ...db, requestsSince: async () => [{ endpoint: 'odds:236,237,234,211,172', ok: true }, { endpoint: 'odds:17,23,8,35,7', ok: true }] } })
  expect(later.errors).toEqual([])
  const { data: ticket } = await user.client.from('tickets').select('status, payout, ticket_selections(result)').single()
  expect(ticket).toEqual({ status: 'won', payout: 187, ticket_selections: [{ result: 'won' }] })
})
