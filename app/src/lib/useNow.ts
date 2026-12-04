import { useEffect, useState } from 'react'

/** The current time, refreshed every 15 seconds, so matches close on screen when they start. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  return now
}
