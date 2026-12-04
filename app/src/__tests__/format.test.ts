import { errorKey } from '@/lib/errors'
import { formatKickoff, formatOdds, formatPoints, initialOf } from '@/lib/format'

test.each([
  ['Žofia', 'Ž'], ['  anna', 'A'], ['👍🏽 Bob', '👍🏽'], ['👨‍👩‍👧 Family', '👨‍👩‍👧'], ['🇸🇰 fan', '🇸🇰'],
  ['Žofia', 'Ž'], ['ß', 'ß'], ['', '?'], ['   ', '?'],
])('initial of %j is %s', (name, initial) => expect(initialOf(name)).toBe(initial))

test('odds keep the precision that decides the payout', () => {
  expect(formatOdds(1.877, 'en')).toBe('1.877')
  expect(formatOdds(4, 'en')).toBe('4.00')
  expect(formatOdds(4.1, 'sk')).toBe('4,10')
})

test('points are grouped for the language', () => {
  expect(formatPoints(1234567, 'en')).toBe('1,234,567')
  expect(formatPoints(1234567, 'de')).toBe('1.234.567')
})

test('kickoff shows the day and the time', () => {
  const text = formatKickoff('2026-12-05T17:30:00Z', 'en')
  expect(text).toMatch(/Sat/)
  expect(text).toContain('5/12') // day first, as everywhere the app is used
  expect(text).toMatch(/\d{1,2}:\d{2}/)
})

test('errors become translation keys', () => {
  expect(errorKey({ message: 'insufficient_points', code: 'P0001' })).toBe('errors.insufficient_points')
  expect(errorKey({ message: 'Invalid login credentials', code: 'invalid_credentials' })).toBe('errors.invalid_credentials')
  expect(errorKey(new TypeError('Network request failed'))).toBe('errors.network')
  expect(errorKey({ message: 'TypeError: Network request failed', code: '' })).toBe('errors.network')
  expect(errorKey({ name: 'AuthRetryableFetchError', message: '{}', status: 0 })).toBe('errors.network')
  expect(errorKey({ message: 'toString' })).toBe('errors.unknown')
  expect(errorKey(null)).toBe('errors.unknown')
})
