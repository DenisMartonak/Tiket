import { afterAll, beforeAll, expect, test } from 'vitest'
import { admin, newUser } from './local'

const matchId = `test-${crypto.randomUUID()}`
let user: Awaited<ReturnType<typeof newUser>>
const bet = (ref: string, stake: number) =>
  user.client.rpc('place_bet', { p_ref: ref, p_stake: stake, p_selections: [{ match_id: matchId, pick: 'home', odds: 2 }] })
const balance = async () => (await user.client.from('leaderboard').select().eq('user_id', user.id).single()).data!.round_balance

beforeAll(async () => {
  const { error } = await admin.from('matches').insert({
    id: matchId, league_id: 236, home_team_id: 1, away_team_id: 2, home_name: 'H', away_name: 'A',
    starts_at: new Date(Date.now() + 60_000).toISOString(),
    odds_home: 2, odds_draw: 3, odds_away: 4, odds_updated_at: new Date().toISOString(),
  })
  if (error) throw error
  user = await newUser('Racer')
})
afterAll(async () => {
  if (user) await admin.auth.admin.deleteUser(user.id)
  await admin.from('matches').delete().eq('id', matchId)
})

test('parallel bets cannot spend the same points, and parallel retries are one bet', async () => {
  const ref = crypto.randomUUID()
  const retries = await Promise.all(Array.from({ length: 5 }, () => bet(ref, 100)))
  expect(retries.map((r) => r.error)).toEqual([null, null, null, null, null])
  expect(new Set(retries.map((r) => r.data)).size).toBe(1)
  expect(await balance()).toBe(900)

  const race = await Promise.all([bet(crypto.randomUUID(), 600), bet(crypto.randomUUID(), 600)])
  expect(race.map((r) => r.error?.message ?? 'ok').sort()).toEqual(['insufficient_points', 'ok'])
  expect(await balance()).toBe(300)
})

test('parallel cancellations pay back once, and parallel retries of an edit are one edit', async () => {
  const before = await balance()
  const { data: first } = await bet(crypto.randomUUID(), 100)
  const ref = crypto.randomUUID()
  const edit = () => user.client.rpc('replace_ticket', { p_ticket: first, p_ref: ref, p_stake: 50, p_selections: [{ match_id: matchId, pick: 'draw', odds: 3 }] })
  const edits = await Promise.all([edit(), edit(), edit(), edit()])
  expect(edits.map((r) => r.error)).toEqual([null, null, null, null])
  expect(new Set(edits.map((r) => r.data)).size).toBe(1)
  expect(await balance()).toBe(before - 50)

  const cancels = await Promise.all(Array.from({ length: 5 }, () => user.client.rpc('cancel_ticket', { p_ticket: edits[0].data })))
  expect(cancels.map((r) => r.error)).toEqual([null, null, null, null, null])
  expect(cancels.map((r) => r.data).sort()).toEqual([false, false, false, false, true])
  expect(await balance()).toBe(before)
})
