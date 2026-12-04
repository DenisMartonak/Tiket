import { createContext, useContext } from 'react'
import { StyleSheet, type TextStyle } from 'react-native'
import { useScheme } from '@/lib/appearance'

/** Ice, rink blue and one loud thing: the yellow paper of a betting slip. */
const light = {
  ice: '#EAF1F6',      // behind everything
  card: '#FFFFFF',     // rows and fields on the ice
  line: '#C9D7E3',
  ink: '#10233F',
  mute: '#52637A',
  accent: '#1B4FA8',   // text and icons
  fill: '#1B4FA8',     // buttons and whatever is chosen
  onFill: '#FFFFFF',
  fillOff: '#7C8CA3',
  slip: '#FFE36E',
  slipEdge: '#E3C23A',
  won: '#146B43',
  lost: '#B3202F',
}
export type Colors = typeof light

/** The same rink with the lights off. The slip stays yellow, with dark print. */
const dark: Colors = {
  ice: '#0D1826',
  card: '#16273A',
  line: '#2C4159',
  ink: '#E8F0F7',
  mute: '#9FB2C6',
  accent: '#8AB8FF',
  fill: '#2B63C6',
  onFill: '#FFFFFF',
  fillOff: '#43566D',
  slip: light.slip,
  slipEdge: light.slipEdge,
  won: '#5CCB93',
  lost: '#FF9096',
}

export const palettes = { light, dark }

/** For anything printed on the yellow slip, whatever the theme. */
export const paper = light

/** Set to `paper` around everything on the slip. */
export const PaperContext = createContext<Colors | null>(null)

export function useColors(): Colors {
  const onPaper = useContext(PaperContext)
  const scheme = useScheme()
  return onPaper ?? palettes[scheme]
}

/** Like StyleSheet.create, for styles that use colours. Returns a hook. */
export function themed<T extends Record<string, TextStyle>>(make: (colors: Colors) => T) {
  const made = new Map<Colors, T>()
  return (): T => {
    const colors = useColors()
    if (!made.has(colors)) made.set(colors, StyleSheet.create(make(colors)) as unknown as T)
    return made.get(colors)!
  }
}

export const fonts = {
  body: 'SofiaSans_400Regular',
  strong: 'SofiaSans_700Bold',
  number: 'SofiaSansExtraCondensed_700Bold',
}

export const space = { xs: 4, s: 8, m: 16, l: 24, xl: 40 }

/** Smallest comfortable touch target. */
export const TOUCH = 48
