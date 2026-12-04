import en from '@/i18n/locales/en.json'

const known = (code: unknown): code is string => typeof code === 'string' && Object.hasOwn(en.errors, code)

/** The translation key for anything the server or the network can throw at us. */
export function errorKey(error: unknown): `errors.${string}` {
  const { message, code, name } = (error ?? {}) as { message?: unknown; code?: unknown; name?: unknown }
  if (known(code)) return `errors.${code}`
  if (known(message)) return `errors.${message}`
  if (name === 'AuthRetryableFetchError' || /network|fetch|timed? ?out|abort/i.test(String(message ?? ''))) return 'errors.network'
  return 'errors.unknown'
}
