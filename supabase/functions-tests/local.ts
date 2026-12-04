import { execFileSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

const env = JSON.parse(
  execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
)
const options = { auth: { persistSession: false, autoRefreshToken: false } }

// Local stack only: these tests create and delete users.
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(env.API_URL)) throw new Error('refusing to run against a remote project')

export const admin = createClient(env.API_URL, env.SERVICE_ROLE_KEY, options)

export async function newUser(name: string) {
  const email = `${crypto.randomUUID()}@test.local`
  const client = createClient(env.API_URL, env.ANON_KEY, options)
  const { data, error } = await client.auth.signUp({ email, password: 'password123', options: { data: { name } } })
  if (error) throw error
  return { id: data.user!.id, email, client }
}
