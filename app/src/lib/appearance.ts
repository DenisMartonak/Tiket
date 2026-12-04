import AsyncStorage from '@react-native-async-storage/async-storage'
import { Appearance, Platform, useColorScheme } from 'react-native'
import { create } from 'zustand'

export type Choice = 'system' | 'light' | 'dark'
export const CHOICES: Choice[] = ['system', 'light', 'dark']

const STORAGE_KEY = 'appearance'

interface AppearanceState {
  choice: Choice
  /** Whether the user has answered the question of the first start. */
  asked: boolean
}

export const useAppearance = create<AppearanceState>(() => ({ choice: 'system', asked: false }))

/** Shows the look without remembering it. */
export function previewAppearance(choice: Choice) {
  useAppearance.setState({ choice })
  // Also for what Android draws itself: the keyboard, dialogs and the picture picker.
  if (Platform.OS !== 'web') Appearance.setColorScheme(choice === 'system' ? 'auto' : choice)
}

export async function setAppearance(choice: Choice) {
  previewAppearance(choice)
  useAppearance.setState({ asked: true })
  await AsyncStorage.setItem(STORAGE_KEY, choice).catch(() => {}) // asked again at the next start
}

export async function loadAppearance() {
  const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null)
  const choice = CHOICES.find((c) => c === saved)
  previewAppearance(choice ?? 'system')
  useAppearance.setState({ asked: choice !== undefined })
}

export function useScheme(): 'light' | 'dark' {
  const choice = useAppearance((s) => s.choice)
  const phone = useColorScheme()
  return choice === 'system' ? (phone === 'dark' ? 'dark' : 'light') : choice
}
