import { createClient } from 'npm:@supabase/supabase-js@2'
import { createJobDb } from '../_shared/db.ts'
import { nhlResult } from '../_shared/feeds/nhl.ts'
import { createOddsPapi } from '../_shared/feeds/oddspapi.ts'
import { runJob } from '../_shared/job.ts'
import { createPushSender } from '../_shared/push.ts'

/** Called every 10 minutes by the database (see trigger_sync). */
Deno.serve(async (request) => {
  const secret = Deno.env.get('CRON_SECRET')
  if (request.method !== 'POST' || !secret || !(await same(request.headers.get('x-cron-secret') ?? '', secret))) {
    return new Response('unauthorized', { status: 401 })
  }

  const client = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const firebase = Deno.env.get('FCM_SERVICE_ACCOUNT')
  const report = await runJob({
    db: createJobDb(client),
    feed: createOddsPapi({ apiKey: Deno.env.get('ODDSPAPI_KEY') ?? '' }),
    nhl: nhlResult,
    push: firebase ? createPushSender(firebase) : null,
    now: new Date(),
    pause: () => new Promise((resolve) => setTimeout(resolve, 3000)),
  })
  console.log(JSON.stringify(report))
  return Response.json(report)
})

/** Compares digests, so the time taken says nothing about the secret. */
async function same(a: string, b: string): Promise<boolean> {
  const digest = async (s: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
  const [x, y] = await Promise.all([digest(a), digest(b)])
  return x.reduce((difference, byte, i) => difference | (byte ^ y[i]), 0) === 0
}
