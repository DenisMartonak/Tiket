import AsyncStorage from '@react-native-async-storage/async-storage'
import Constants from 'expo-constants'
import * as Notifications from 'expo-notifications'
import { setLanguage } from '@/i18n'
import { askAfterFirstBet, disablePush, enablePush, pushAvailable, pushState, syncPushToken, ticketFromResponse } from '@/lib/push'
import { useSession } from '@/lib/session'
import { supabase } from '@/lib/supabase'

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { push: true } } } }))
jest.mock('expo-notifications', () => ({
  AndroidImportance: { HIGH: 4 },
  getPermissionsAsync: jest.fn(), requestPermissionsAsync: jest.fn(), setNotificationChannelAsync: jest.fn(async () => null),
  getDevicePushTokenAsync: jest.fn(), unregisterForNotificationsAsync: jest.fn(async () => {}),
}))
const N = jest.mocked(Notifications)
const rpc = jest.spyOn(supabase, 'rpc')
const permission = (granted: boolean, canAskAgain = true) => ({ granted, canAskAgain, status: granted ? 'granted' : 'denied' }) as any
const registered = () => rpc.mock.calls.filter(([name]) => name === 'register_push_token').map(([, args]) => args)

beforeEach(async () => {
  jest.clearAllMocks()
  await AsyncStorage.clear()
  await setLanguage('sk')
  useSession.setState({ userId: 'me', loading: false })
  rpc.mockResolvedValue({ data: null, error: null } as any)
  N.getPermissionsAsync.mockResolvedValue(permission(false))
  N.requestPermissionsAsync.mockResolvedValue(permission(true))
  N.getDevicePushTokenAsync.mockResolvedValue({ type: 'android', data: 'phone-1' } as any)
})

test('the first bet asks for permission, later ones do not', async () => {
  await askAfterFirstBet()
  await askAfterFirstBet()
  expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1)
  expect(registered()).toEqual([{ p_token: 'phone-1', p_lang: 'sk' }])
  expect(await pushState()).toBe('off') // permission is still mocked as missing
})

test('the channel exists before the token is requested', async () => {
  await enablePush()
  expect(N.setNotificationChannelAsync.mock.calls[0][0]).toBe('results')
  expect(N.setNotificationChannelAsync.mock.invocationCallOrder[0]).toBeLessThan(N.getDevicePushTokenAsync.mock.invocationCallOrder[0])
})

test('refusing leaves notifications off and registers nothing', async () => {
  N.requestPermissionsAsync.mockResolvedValue(permission(false, false))
  expect(await enablePush()).toBe('denied')
  expect(registered()).toEqual([])
  expect(await pushState()).toBe('off')
})

test('a build without Firebase does not crash', async () => {
  N.getDevicePushTokenAsync.mockRejectedValue(new Error('Default FirebaseApp is not initialized'))
  expect(await enablePush()).toBe('unavailable')
  await expect(syncPushToken()).resolves.toBeUndefined()
})

test('at start and on a language change the phone is registered again, only if switched on', async () => {
  N.getPermissionsAsync.mockResolvedValue(permission(true))
  await syncPushToken()
  expect(registered()).toEqual([])
  await enablePush()
  await setLanguage('hu')
  await syncPushToken()
  expect(registered().at(-1)).toEqual({ p_token: 'phone-1', p_lang: 'hu' })
  expect(await pushState()).toBe('on')
})

test('switching off unregisters, and stays off', async () => {
  N.getPermissionsAsync.mockResolvedValue(permission(true))
  await enablePush()
  await disablePush()
  expect(rpc).toHaveBeenLastCalledWith('unregister_push_token', { p_token: 'phone-1' })
  expect(await pushState()).toBe('off')
  const before = registered().length
  await syncPushToken()
  expect(registered()).toHaveLength(before)
})

test('the ticket to open is read from a tapped notification', () => {
  const tapped = (data: unknown) => ({ notification: { request: { content: { data } } } }) as any
  const id = '3f0e8a44-5b1c-4e7e-9d52-0a8a3d0f6b11'
  expect(ticketFromResponse(tapped({ ticketId: id }))).toBe(id)
  expect(ticketFromResponse(tapped({ ticketId: '../profile' }))).toBeNull()
  expect(ticketFromResponse(tapped(null))).toBeNull()
  expect(ticketFromResponse(null)).toBeNull()
})

test('a build without Firebase never asks about notifications', async () => {
  Constants.expoConfig!.extra!.push = false
  expect(pushAvailable()).toBe(false)
  await askAfterFirstBet()
  expect(N.requestPermissionsAsync).not.toHaveBeenCalled()
  Constants.expoConfig!.extra!.push = true
  expect(pushAvailable()).toBe(true)
  await askAfterFirstBet()
  expect(N.requestPermissionsAsync).toHaveBeenCalledTimes(1)
})
