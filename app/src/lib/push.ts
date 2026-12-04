import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { currentLanguage, t } from '@/i18n'
import { beforeSignOut, useSession } from './session'
import { supabase } from './supabase'

export type PushOutcome = 'on' | 'denied' | 'unavailable'

const ASKED = 'push.asked'
const ON = 'push.on'
const CHANNEL = 'results'

/** Whether this build was made with Firebase. Without it nothing about notifications is shown. */
export const pushAvailable = () => Constants.expoConfig?.extra?.push === true

async function deviceToken(): Promise<string> {
  // Android shows notifications only in a channel, which must exist first.
  await Notifications.setNotificationChannelAsync(CHANNEL, { name: t('push.channel'), importance: Notifications.AndroidImportance.HIGH })
  return (await Notifications.getDevicePushTokenAsync()).data as string
}

async function register() {
  const { error } = await supabase.rpc('register_push_token', { p_token: await deviceToken(), p_lang: currentLanguage() })
  if (error) throw error
}

export async function enablePush(): Promise<PushOutcome> {
  try {
    const current = await Notifications.getPermissionsAsync()
    if (!current.granted && !(await Notifications.requestPermissionsAsync()).granted) return 'denied'
    await register()
    await AsyncStorage.setItem(ON, '1')
    return 'on'
  } catch {
    return 'unavailable' // no Firebase in this build, no Google services, or no connection
  }
}

async function unregister() {
  try {
    const { error } = await supabase.rpc('unregister_push_token', { p_token: await deviceToken() })
    if (error) throw error
  } catch {
    // The server could not be told, so make the old address useless instead.
    await Notifications.unregisterForNotificationsAsync().catch(() => {})
  }
}

export async function disablePush() {
  await AsyncStorage.removeItem(ON)
  await unregister()
}

export async function pushState(): Promise<'on' | 'off'> {
  if ((await AsyncStorage.getItem(ON)) !== '1') return 'off'
  const { granted } = await Notifications.getPermissionsAsync().catch(() => ({ granted: false }))
  return granted ? 'on' : 'off'
}

/** Keeps the phone's address, owner and language up to date. Does nothing if switched off. */
export async function syncPushToken(): Promise<void> {
  if (!useSession.getState().userId || (await pushState()) === 'off') return
  await register().catch(() => {}) // tried again at the next start
}

/** Asks once, when the first bet gives a reason to. */
export async function askAfterFirstBet() {
  if (!pushAvailable() || (await AsyncStorage.getItem(ASKED))) return
  await AsyncStorage.setItem(ASKED, '1')
  await enablePush()
}

export function ticketFromResponse(response: Notifications.NotificationResponse | null | undefined): string | null {
  const id = response?.notification.request.content.data?.ticketId
  return typeof id === 'string' && /^[0-9a-f-]{36}$/i.test(id) ? id : null
}

beforeSignOut(async () => {
  if ((await AsyncStorage.getItem(ON)) === '1') await unregister()
})
