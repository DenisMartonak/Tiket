import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'
import type { JobDb } from './job.ts'

/** JobDb on the real database. Needs a service-role client. */
export function createJobDb(client: SupabaseClient): JobDb {
  async function rpc(name: string, args: Record<string, unknown> = {}): Promise<any> {
    const { data, error } = await client.rpc(name, args)
    if (error) throw new Error(`${name}: ${error.message}`)
    return data
  }
  async function rows(query: PromiseLike<{ data: any; error: { message: string } | null }>): Promise<any[]> {
    const { data, error } = await query
    if (error) throw new Error(error.message)
    return data ?? []
  }

  return {
    async ensureRound() {
      await rpc('ensure_round')
    },
    async usage() {
      const [usage] = await rpc('feed_usage')
      return usage
    },
    async logRequest(purpose, endpoint, ok) {
      await rows(client.from('feed_requests').insert({ purpose, endpoint, ok }))
    },
    async requestsSince(since) {
      return await rows(client.from('feed_requests').select('endpoint, ok').gte('created_at', since.toISOString()))
    },
    async leagues() {
      return await rows(client.from('leagues').select('id, sport').eq('active', true).order('sort'))
    },
    async applyOdds(p_rows) {
      await rpc('apply_odds', { p_rows })
    },
    async applyFixtures(p_sport, p_rows) {
      await rpc('apply_fixtures', { p_sport, p_rows })
    },
    async leaguesMissingNames() {
      return await rpc('leagues_missing_names')
    },
    async dueMatches(now, p_limit) {
      const found: any[] = await rpc('due_matches', { p_now: now.toISOString(), p_limit })
      return found.map((m) => ({
        id: m.id, leagueId: m.league_id, sport: m.sport, homeName: m.home_name, awayName: m.away_name,
        startsAt: new Date(m.starts_at), attempts: m.attempts,
      }))
    },
    async recordAttempt(p_match, next) {
      await rpc('record_result_attempt', { p_match, p_next: next.toISOString() })
    },
    async settle(p_match, p_home, p_away) {
      await rpc('settle_match', { p_match, p_home, p_away })
    },
    async voidMatch(p_match) {
      await rpc('void_match', { p_match })
    },
    async closeRounds() {
      return await rpc('close_rounds')
    },
    async claimPushes(p_limit) {
      const claimed: any[] = await rpc('claim_pushes', { p_limit })
      return claimed.map(({ ticket_id, ...rest }) => ({ ticketId: ticket_id, ...rest }))
    },
    async finishPush(p_ticket, p_token, p_result) {
      await rpc('finish_push', { p_ticket, p_token, p_result })
    },
  }
}
