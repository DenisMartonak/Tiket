import AsyncStorage from '@react-native-async-storage/async-storage'
import { getLocales } from 'expo-localization'
import { readFileSync } from 'fs'
import { join } from 'path'
import { currentLanguage, LANGUAGES, loadLanguage, setLanguage, t } from '@/i18n'
import { SimplePluralRules } from '@/i18n/plurals'
import cs from '@/i18n/locales/cs.json'
import de from '@/i18n/locales/de.json'
import en from '@/i18n/locales/en.json'
import hu from '@/i18n/locales/hu.json'
import sk from '@/i18n/locales/sk.json'

jest.mock('expo-localization', () => ({ getLocales: jest.fn(() => [{ languageCode: 'en', languageTag: 'en-US' }]) }))
const phoneSpeaks = (languageCode: string | null) => (getLocales as jest.Mock).mockReturnValue([{ languageCode }])

const files: Record<string, object> = { sk, cs, en, de, hu }
const PLURAL = /_(zero|one|two|few|many|other)$/
const flat = (value: object, prefix = ''): [string, string][] =>
  Object.entries(value).flatMap(([k, v]) => (typeof v === 'string' ? [[prefix + k, v] as [string, string]] : flat(v, `${prefix}${k}.`)))
const placeholders = (s: string) => (s.match(/{{\w+}}/g) ?? []).sort().join()

describe.each(Object.keys(files))('%s', (lang) => {
  const entries = flat(files[lang])
  const keys = entries.map(([k]) => k)
  const reference = new Map(flat(en))

  test('has the same texts as English, none empty, with the same placeholders', () => {
    const base = (list: string[]) => [...new Set(list.map((k) => k.replace(PLURAL, '_')))].sort()
    expect(base(keys)).toEqual(base([...reference.keys()]))
    for (const [key, text] of entries) {
      expect([key, text.trim()]).not.toEqual([key, ''])
      const original = reference.get(key) ?? reference.get(key.replace(PLURAL, '_other'))!
      expect([key, placeholders(text)]).toEqual([key, placeholders(original)])
    }
  })

  test('has every plural form of the language', () => {
    const forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories
    for (const stem of new Set(keys.filter((k) => PLURAL.test(k)).map((k) => k.replace(PLURAL, ''))))
      for (const form of forms) expect(keys).toContain(`${stem}_${form}`)
  })

  test('our plural rules agree with the standard ones', () => {
    for (const n of [...Array(130).keys(), 1.5, 1000])
      expect([n, new SimplePluralRules(lang).select(n)]).toEqual([n, new Intl.PluralRules(lang).select(n)])
  })
})

test('every league and every server error has a text', () => {
  const sql = (name: string) => readFileSync(join(__dirname, '../../../supabase/migrations', name), 'utf8')
  const leagues = ['20261204000100_schema.sql', '20261204001000_leagues.sql']
    .flatMap((file) => [...sql(file).matchAll(/\(\d+,\s+'\w+',\s+'(\w+)'/g)].map((m) => m[1]))
  expect(leagues).toHaveLength(12) // two of them switched off, but old tickets may still name them
  expect(Object.keys(en.leagues).sort()).toEqual([...leagues].sort())
  const codes = ['20261204000300_betting.sql', '20261204001100_change_ticket.sql']
    .flatMap((file) => [...sql(file).matchAll(/raise exception '(\w+)'/g)].map((m) => m[1]))
  expect(new Set(codes).size).toBe(13)
  expect(Object.keys(en.errors)).toEqual(expect.arrayContaining(codes))
})

describe('choosing the language', () => {
  beforeEach(() => AsyncStorage.clear())

  test.each([['sk', 'sk'], ['hu', 'hu'], ['fr', 'en'], [null, 'en']])('phone language %s gives %s', async (phone, expected) => {
    phoneSpeaks(phone)
    await loadLanguage()
    expect(currentLanguage()).toBe(expected)
  })

  test('a saved choice wins over the phone', async () => {
    phoneSpeaks('sk')
    await setLanguage('de')
    expect(t('tabs.leaderboard')).toBe(de.tabs.leaderboard)
    await loadLanguage()
    expect(currentLanguage()).toBe('de')
    expect(LANGUAGES.map((l) => l.code)).toEqual(['sk', 'cs', 'en', 'de', 'hu'])
  })

  test('Slovak plurals', async () => {
    await setLanguage('sk')
    expect([1, 3, 5].map((count) => t('leaderboard.daysLeft', { count }))).toEqual([
      'Kolo končí o 1 deň', 'Kolo končí o 3 dni', 'Kolo končí o 5 dní',
    ])
  })
})
