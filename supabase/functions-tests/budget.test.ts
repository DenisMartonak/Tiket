import { expect, test } from 'vitest'
import { canSpend } from '../functions/_shared/budget.ts'

test('nothing may pass 245 requests in 31 days', () => {
  expect(canSpend('odds_reserved', { total: 243, extras: 0 }, 2)).toBe(true)
  expect(canSpend('odds_reserved', { total: 244, extras: 0 }, 2)).toBe(false)
  expect(canSpend('result', { total: 245, extras: 0 }, 1)).toBe(false)
})

test('results and fixtures leave 62 requests for the daily odds', () => {
  for (const purpose of ['result', 'fixtures'] as const) {
    expect(canSpend(purpose, { total: 200, extras: 182 }, 1)).toBe(true)
    expect(canSpend(purpose, { total: 200, extras: 183 }, 1)).toBe(false)
  }
  expect(canSpend('odds_reserved', { total: 200, extras: 183 }, 2)).toBe(true)
})

test('the optional odds refresh gives way before results do', () => {
  expect(canSpend('odds_optional', { total: 200, extras: 161 }, 2)).toBe(true)
  expect(canSpend('odds_optional', { total: 200, extras: 162 }, 2)).toBe(false)
})
