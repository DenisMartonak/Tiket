import { create } from 'zustand'
import { queryClient } from './query'
import { supabase } from './supabase'

interface SessionState {
  userId: string | null
  loading: boolean
}

export const useSession = create<SessionState>(() => ({ userId: null, loading: true }))

const goodbyes = new Set<() => Promise<unknown>>()
const listeners = new Set<() => void>()

/** Runs while the user is still signed in. May fail or be slow without blocking the sign-out. */
export function beforeSignOut(action: () => Promise<unknown>) {
  goodbyes.add(action)
  return () => void goodbyes.delete(action)
}

/** Runs whenever somebody else, or nobody, becomes the user of this phone. */
export function onUserChange(action: () => void) {
  listeners.add(action)
  return () => void listeners.delete(action)
}

/** Call once, when the app starts. */
export function startSession() {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    const userId = session?.user.id ?? null
    const previous = useSession.getState().userId
    if (previous !== null && previous !== userId) {
      queryClient.clear()
      listeners.forEach((action) => action())
    }
    useSession.setState({ userId, loading: false })
  })
  return () => data.subscription.unsubscribe()
}

export async function signOut() {
  let timer: ReturnType<typeof setTimeout> | undefined
  const limit = new Promise((resolve) => { timer = setTimeout(resolve, 4000) })
  await Promise.race([Promise.allSettled([...goodbyes].map((action) => action())), limit])
  clearTimeout(timer)
  const { error } = await supabase.auth.signOut({ scope: 'local' })
  if (error) throw error
}
