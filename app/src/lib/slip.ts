import { randomUUID } from 'expo-crypto'
import { create } from 'zustand'
import { onUserChange } from './session'

export type Pick = 'home' | 'draw' | 'away'
export type Sport = 'hockey' | 'football'
export const MAX_PICKS = 10

export interface SlipMatch {
  id: string
  home: string
  away: string
  sport: Sport
  startsAt: string
  odds: Record<Pick, number>
}

export interface SlipItem {
  matchId: string
  home: string
  away: string
  sport: Sport
  startsAt: string
  pick: Pick
  odds: number
}

interface SlipState {
  items: SlipItem[]
  /** As typed. */
  stake: string
  /** Identifies this exact bet, so that sending it twice places it once. */
  ref: string
  /** Returns false if the slip is full. */
  toggle(match: SlipMatch, pick: Pick): boolean
  remove(matchId: string): void
  setStake(stake: string): void
  applyNewOdds(rows: { match_id: string; pick: string; odds: number }[]): void
  clear(): void
  totalOdds(): number
  payout(stake: number): number
}

/** Odds have at most three decimals, so whole thousandths keep the maths exact. */
const product = (items: SlipItem[]) => items.reduce((total, i) => total * BigInt(Math.round(i.odds * 1000)), 1n)

export const useSlip = create<SlipState>((set, get) => {
  const change = (values: { items?: SlipItem[]; stake?: string }) => set({ ...values, ref: randomUUID() })
  return {
    items: [],
    stake: '',
    ref: randomUUID(),
    toggle(match, pick) {
      const { items } = get()
      const current = items.find((i) => i.matchId === match.id)
      if (current?.pick === pick) {
        get().remove(match.id)
        return true
      }
      if (!current && items.length >= MAX_PICKS) return false
      const { id: matchId, home, away, sport, startsAt } = match
      const item: SlipItem = { matchId, home, away, sport, startsAt, pick, odds: match.odds[pick] }
      change({ items: current ? items.map((i) => (i === current ? item : i)) : [...items, item] })
      return true
    },
    remove: (matchId) => change({ items: get().items.filter((i) => i.matchId !== matchId) }),
    setStake: (stake) => {
      if (stake !== get().stake) change({ stake })
    },
    applyNewOdds: (rows) =>
      change({
        items: get().items.map((i) => {
          const row = rows.find((r) => r.match_id === i.matchId && r.pick === i.pick)
          return row ? { ...i, odds: row.odds } : i
        }),
      }),
    clear: () => change({ items: [], stake: '' }),
    totalOdds: () => Number(product(get().items)) / 1000 ** get().items.length,
    payout: (stake) => Number((BigInt(stake) * product(get().items)) / 1000n ** BigInt(get().items.length)),
  }
})

onUserChange(() => useSlip.getState().clear())

/** Whole numbers of at least 1. Anything unclear is refused rather than guessed. */
export function parseStake(text: string): number | null {
  const trimmed = text.trim()
  if (!/^[0-9]+$/.test(trimmed)) return null
  const value = Number(trimmed)
  return Number.isSafeInteger(value) && value >= 1 ? value : null
}
