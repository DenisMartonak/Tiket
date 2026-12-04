import { queryClient } from '@/lib/query'
import { beforeSignOut, onUserChange, signOut, startSession, useSession } from '@/lib/session'
import { supabase } from '@/lib/supabase'

let emit: (event: string, session: unknown) => void
const steps: string[] = []
jest.spyOn(supabase.auth, 'onAuthStateChange').mockImplementation(((cb: any) => {
  emit = cb
  return { data: { subscription: { unsubscribe: () => {} } } }
}) as any)
const authSignOut = jest.spyOn(supabase.auth, 'signOut')

startSession()
onUserChange(() => steps.push('user changed'))
const user = (id: string) => ({ user: { id } })

beforeEach(() => {
  emit('SIGNED_IN', user('anna'))
  steps.length = 0
  authSignOut.mockImplementation(async () => {
    steps.push('signed out')
    emit('SIGNED_OUT', null)
    return { error: null }
  })
})

test('follows who is signed in', () => {
  expect(useSession.getState()).toEqual({ userId: 'anna', loading: false })
  emit('SIGNED_OUT', null)
  expect(useSession.getState().userId).toBeNull()
})

test('signing out first says goodbye to the push service, then clears everything', async () => {
  queryClient.setQueryData(['tickets'], ['anna secret'])
  const stop = beforeSignOut(async () => void steps.push('unregistered'))
  await signOut()
  stop()
  expect(steps).toEqual(['unregistered', 'signed out', 'user changed'])
  expect(queryClient.getQueryData(['tickets'])).toBeUndefined()
})

test('still signs out when unregistering fails or hangs', async () => {
  jest.useFakeTimers()
  const stops = [beforeSignOut(async () => { throw new Error('offline') }), beforeSignOut(() => new Promise(() => {}))]
  const done = signOut()
  await jest.advanceTimersByTimeAsync(5000)
  await done
  stops.forEach((stop) => stop())
  jest.useRealTimers()
  expect(steps).toContain('signed out')
})

test('a different user never sees cached data, even without a sign-out in between', () => {
  queryClient.setQueryData(['tickets'], ['anna secret'])
  emit('TOKEN_REFRESHED', user('anna'))
  expect(queryClient.getQueryData(['tickets'])).toEqual(['anna secret'])
  emit('SIGNED_IN', user('peter'))
  expect(queryClient.getQueryData(['tickets'])).toBeUndefined()
  expect(steps).toEqual(['user changed'])
})

test('a failed sign-out is reported', async () => {
  authSignOut.mockResolvedValue({ error: new Error('Network request failed') } as any)
  await expect(signOut()).rejects.toThrow('Network')
})
