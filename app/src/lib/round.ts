const localDay = (time: number) => {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bratislava', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(time))
  return Date.parse(`${day}T00:00:00Z`) / 86_400_000
}

/** Days until the round changes, by the Bratislava calendar. 1 means tonight at midnight. */
export const daysLeft = (endsAt: string, now: number) => Math.max(0, localDay(Date.parse(endsAt)) - localDay(now))
