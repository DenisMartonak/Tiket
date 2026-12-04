/** The first visible character of a name, whole even if it is an emoji or has an accent. */
export function initialOf(name: string): string {
  const points = Array.from(name.trim())
  if (points.length === 0) return '?'
  const code = (i: number) => points[i]?.codePointAt(0) ?? 0
  const isFlag = (c: number) => c >= 0x1f1e6 && c <= 0x1f1ff
  const extends_ = (c: number) =>
    (c >= 0x0300 && c <= 0x036f) || c === 0xfe0f || c === 0x20e3 || (c >= 0x1f3fb && c <= 0x1f3ff)

  let end = 1
  if (isFlag(code(0)) && isFlag(code(1))) end = 2
  while (end < points.length) {
    if (extends_(code(end))) end += 1
    else if (code(end) === 0x200d && end + 1 < points.length) end += 2 // joined emoji
    else break
  }
  const initial = points.slice(0, end).join('')
  const upper = initial.toLocaleUpperCase()
  // Some letters become two when capitalised, such as ß.
  return Array.from(upper).length === end ? upper : initial
}

export const formatPoints = (points: number, lang: string) => new Intl.NumberFormat(lang).format(points)

export const formatOdds = (odds: number, lang: string) =>
  new Intl.NumberFormat(lang, { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(odds)

/** In the phone's time zone. English dates are written day first, for players in Europe. */
export const formatKickoff = (iso: string, lang: string) =>
  new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  )
