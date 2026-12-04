import AsyncStorage from '@react-native-async-storage/async-storage'
import { fireEvent, render, screen } from '@testing-library/react-native'
import { StyleSheet } from 'react-native'
import '@/i18n'
import { FirstStart } from '@/components/FirstStart'
import { SlipPaper } from '@/components/SlipPaper'
import { Txt } from '@/components/Txt'
import en from '@/i18n/locales/en.json'
import { loadAppearance, useAppearance } from '@/lib/appearance'
import { palettes } from '@/theme'

const colorOf = (text: string) => StyleSheet.flatten(screen.getByText(text).props.style).color

beforeEach(async () => {
  await AsyncStorage.clear()
  await loadAppearance()
})

test('the first start asks, shows the choice at once and remembers it', async () => {
  expect(useAppearance.getState().asked).toBe(false)
  await render(<FirstStart />)
  await fireEvent.press(screen.getByRole('radio', { name: en.theme.dark }))
  expect(colorOf(en.theme.question)).toBe(palettes.dark.ink)
  await fireEvent.press(screen.getByRole('radio', { name: en.theme.light }))
  expect(colorOf(en.theme.question)).toBe(palettes.light.ink)
  await fireEvent.press(screen.getByRole('radio', { name: en.theme.dark }))
  expect(useAppearance.getState().asked).toBe(false)
  await fireEvent.press(screen.getByRole('button', { name: en.theme.continue }))

  useAppearance.setState({ choice: 'light', asked: false })
  await loadAppearance()
  expect(useAppearance.getState()).toMatchObject({ choice: 'dark', asked: true })
})

test('accepting the default also counts as an answer', async () => {
  await render(<FirstStart />)
  await fireEvent.press(screen.getByRole('button', { name: en.theme.continue }))
  await loadAppearance()
  expect(useAppearance.getState()).toMatchObject({ choice: 'system', asked: true })
})

test('text on the yellow slip stays dark in dark mode', async () => {
  useAppearance.setState({ choice: 'dark' })
  await render(<><Txt>outside</Txt><SlipPaper><Txt>inside</Txt></SlipPaper></>)
  expect(colorOf('outside')).toBe(palettes.dark.ink)
  expect(colorOf('inside')).toBe(palettes.light.ink)
})

/** WCAG contrast. */
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
test.each(Object.entries(palettes))('%s text is readable on every background', (_name, c) => {
  for (const text of [c.ink, c.mute, c.accent, c.won, c.lost]) {
    for (const back of [c.ice, c.card]) expect([text, back, contrast(text, back) >= 4.5]).toEqual([text, back, true])
  }
  expect(contrast(c.onFill, c.fill)).toBeGreaterThanOrEqual(4.5)
  for (const text of [palettes.light.ink, palettes.light.won, palettes.light.lost]) expect(contrast(text, c.slip)).toBeGreaterThanOrEqual(4.5)
})
