import { useEffect, useState } from 'react'

/** Seconds left before "resend" is allowed again. */
export function useCooldown(initialSeconds = 0) {
  const [until, setUntil] = useState(() => (initialSeconds ? Date.now() + initialSeconds * 1000 : 0))
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (until <= now) return
    const id = window.setInterval(() => setNow(Date.now()), 500)
    return () => window.clearInterval(id)
  }, [until, now])
  const left = Math.max(0, Math.ceil((until - now) / 1000))
  return { left, start: (s = 60) => { const t = Date.now(); setNow(t); setUntil(t + s * 1000) } }
}
