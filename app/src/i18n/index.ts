import AsyncStorage from '@react-native-async-storage/async-storage'
import { getLocales } from 'expo-localization'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import cs from './locales/cs.json'
import de from './locales/de.json'
import en from './locales/en.json'
import hu from './locales/hu.json'
import sk from './locales/sk.json'
import { installPluralRules } from './plurals'

export type Language = 'sk' | 'cs' | 'en' | 'de' | 'hu'

export const LANGUAGES: { code: Language; name: string }[] = [
  { code: 'sk', name: 'Slovenčina' },
  { code: 'cs', name: 'Čeština' },
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
  { code: 'hu', name: 'Magyar' },
]

const STORAGE_KEY = 'language'
const supported = (code: string | null | undefined): code is Language => LANGUAGES.some((l) => l.code === code)

installPluralRules()
void i18n.use(initReactI18next).init({
  resources: { sk: { translation: sk }, cs: { translation: cs }, en: { translation: en }, de: { translation: de }, hu: { translation: hu } },
  lng: 'en',
  fallbackLng: 'en',
  initAsync: false,
  interpolation: { escapeValue: false },
})

export const t = i18n.t.bind(i18n)

export const currentLanguage = () => i18n.language as Language

/** The saved choice, or else the phone's language, or else English. */
export async function loadLanguage() {
  const saved = await AsyncStorage.getItem(STORAGE_KEY).catch(() => null)
  const phone = getLocales()[0]?.languageCode
  await i18n.changeLanguage(supported(saved) ? saved : supported(phone) ? phone : 'en')
}

export async function setLanguage(language: Language) {
  await i18n.changeLanguage(language)
  await AsyncStorage.setItem(STORAGE_KEY, language)
}
