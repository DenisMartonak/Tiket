export type PushResult = 'sent' | 'retry' | 'dead_token'
export type TicketStatus = 'won' | 'lost' | 'refunded'
export interface PushText {
  title: string
  body: string
}
export interface PushSender {
  send(token: string, text: PushText, ticketId: string): Promise<PushResult>
}

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string }
interface Texts {
  points: Forms
  won: [string, string]
  lost: [string, string]
  refunded: [string, string]
}

const TEXTS: Record<string, Texts> = {
  sk: {
    points: { one: 'bod', few: 'body', other: 'bodov' },
    won: ['Tvoj tiket vyhral', 'Výhra'], lost: ['Tvoj tiket prehral', 'Stávka'], refunded: ['Stávka vrátená', 'Na konto sa vrátilo'],
  },
  cs: {
    points: { one: 'bod', few: 'body', other: 'bodů' },
    won: ['Tvůj tiket vyhrál', 'Výhra'], lost: ['Tvůj tiket prohrál', 'Sázka'], refunded: ['Sázka vrácena', 'Na konto se vrátilo'],
  },
  en: {
    points: { one: 'point', other: 'points' },
    won: ['Your ticket won', 'Payout'], lost: ['Your ticket lost', 'Stake'], refunded: ['Stake refunded', 'Returned'],
  },
  de: {
    points: { one: 'Punkt', other: 'Punkte' },
    won: ['Dein Wettschein hat gewonnen', 'Gewinn'], lost: ['Dein Wettschein hat verloren', 'Einsatz'], refunded: ['Einsatz erstattet', 'Zurück'],
  },
  hu: {
    points: { other: 'pont' },
    won: ['Nyert a szelvényed', 'Nyeremény'], lost: ['Vesztett a szelvényed', 'Tét'], refunded: ['Tét visszatérítve', 'Visszakapott'],
  },
}

export function pushText(lang: string, status: TicketStatus, stake: number, payout: number): PushText {
  const key = lang in TEXTS ? lang : 'en'
  const texts = TEXTS[key]
  const [title, label] = texts[status]
  const amount = status === 'won' ? payout : stake
  const unit = texts.points[new Intl.PluralRules(key).select(amount)] ?? texts.points.other
  return { title, body: `${label}: ${new Intl.NumberFormat(key).format(amount)} ${unit}` }
}

/** Sends through Firebase Cloud Messaging, signed in as a service account. */
export function createPushSender(serviceAccountJson: string, fetchFn: typeof fetch = fetch): PushSender {
  const account = JSON.parse(serviceAccountJson) as { project_id: string; client_email: string; private_key: string }
  let login: Promise<string> | null = null

  return {
    async send(token, text, ticketId) {
      let access: string
      try {
        access = await (login ??= signIn(account, fetchFn))
      } catch {
        login = null
        return 'retry'
      }
      let response: Response
      try {
        response = await fetchFn(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${access}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: text,
              data: { ticketId },
              android: { priority: 'high', notification: { channel_id: 'results', tag: ticketId } },
            },
          }),
          signal: AbortSignal.timeout(15_000),
        })
      } catch {
        // It may have been delivered. A lost notification is better than a duplicate.
        return 'sent'
      }
      if (response.ok) return 'sent'
      const body = await response.json().catch(() => null)
      const codes = (body?.error?.details ?? []).map((d: { errorCode?: string }) => d.errorCode)
      return codes.includes('UNREGISTERED') || codes.includes('SENDER_ID_MISMATCH') ? 'dead_token' : 'retry'
    },
  }
}

async function signIn(account: { client_email: string; private_key: string }, fetchFn: typeof fetch): Promise<string> {
  const audience = 'https://oauth2.googleapis.com/token'
  const issued = Math.floor(Date.now() / 1000)
  const encode = (bytes: Uint8Array) =>
    btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  const part = (value: object) => encode(new TextEncoder().encode(JSON.stringify(value)))
  const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({
    iss: account.client_email,
    scope: 'https://www.googleapis.com/auth/firebase.messaging',
    aud: audience,
    iat: issued,
    exp: issued + 3600,
  })}`
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0))
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(unsigned))

  const response = await fetchFn(audience, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${encode(new Uint8Array(signature))}`,
    }),
    signal: AbortSignal.timeout(15_000),
  })
  if (!response.ok) throw new Error(`Google sign-in: HTTP ${response.status}`)
  return (await response.json()).access_token
}
