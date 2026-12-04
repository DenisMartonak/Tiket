import { generateKeyPairSync } from 'node:crypto'
import { expect, test } from 'vitest'
import { createPushSender, pushText } from '../functions/_shared/push.ts'

const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const account = JSON.stringify({
  project_id: 'demo', client_email: 'bot@demo.test',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
})
const text = { title: 'T', body: 'B' }

function sender(answer: () => Response | Promise<Response>) {
  const sent: { url: string; body: any; auth: string | null }[] = []
  const push = createPushSender(account, (async (url: any, init: any) => {
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 })
    sent.push({ url: String(url), body: JSON.parse(init.body), auth: new Headers(init.headers).get('authorization') })
    return answer()
  }) as typeof fetch)
  return { push, sent }
}

test('sends to the right phone, with the ticket to open', async () => {
  const { push, sent } = sender(() => Response.json({ name: 'ok' }))
  expect(await push.send('phone', text, 'ticket-1')).toBe('sent')
  expect(sent[0].url).toBe('https://fcm.googleapis.com/v1/projects/demo/messages:send')
  expect(sent[0].auth).toBe('Bearer tok')
  expect(sent[0].body.message).toMatchObject({
    token: 'phone', notification: text, data: { ticketId: 'ticket-1' },
    android: { notification: { channel_id: 'results', tag: 'ticket-1' } },
  })
})

test.each([
  [404, 'UNREGISTERED', 'dead_token'],
  [403, 'SENDER_ID_MISMATCH', 'dead_token'],
  [429, 'QUOTA_EXCEEDED', 'retry'],
  [503, 'UNAVAILABLE', 'retry'],
  [401, 'THIRD_PARTY_AUTH_ERROR', 'retry'],
  [404, 'NOT_FOUND', 'retry'],
])('HTTP %i %s means %s', async (status, errorCode, expected) => {
  const { push } = sender(() => Response.json({ error: { details: [{ errorCode }] } }, { status }))
  expect(await push.send('phone', text, 't')).toBe(expected)
})

test('no reply counts as sent, because it may have arrived', async () => {
  const { push } = sender(() => Promise.reject(new DOMException('timeout', 'TimeoutError')))
  expect(await push.send('phone', text, 't')).toBe('sent')
})

test('a failed login to Google is retried', async () => {
  const push = createPushSender(account, (async () => new Response('no', { status: 500 })) as typeof fetch)
  expect(await push.send('phone', text, 't')).toBe('retry')
})

test('texts in every language', () => {
  expect(pushText('sk', 'won', 100, 187)).toEqual({ title: 'Tvoj tiket vyhral', body: 'Výhra: 187 bodov' })
  expect(pushText('sk', 'won', 1, 3).body).toBe('Výhra: 3 body')
  expect(pushText('sk', 'lost', 1, 0).body).toBe('Stávka: 1 bod')
  for (const lang of ['sk', 'cs', 'en', 'de', 'hu']) {
    for (const status of ['won', 'lost', 'refunded'] as const) {
      const { title, body } = pushText(lang, status, 100, status === 'lost' ? 0 : 187)
      expect(title).not.toBe('')
      expect(body).toContain(status === 'won' ? '187' : '100')
    }
  }
  expect(pushText('xx', 'won', 1, 2).title).toBe(pushText('en', 'won', 1, 2).title)
})
