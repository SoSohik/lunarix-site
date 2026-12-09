import { useEffect, useState } from 'react'
import { backend } from './api'
import { validEmail } from './profile'

export type EmailCheck = 'same' | 'invalid' | 'checking' | 'free' | 'taken' | 'error'

/** Live check that no other account uses the new email (debounced). */
export function useEmailCheck(input: string, current: string, delay = 400): EmailCheck | null {
  const email = input.trim().toLowerCase()
  const unchanged = !email || email === current.toLowerCase()
  const local: EmailCheck | null = unchanged ? null : validEmail(email) ? null : 'invalid'
  const [remote, setRemote] = useState<{ email: string; state: EmailCheck } | null>(null)
  useEffect(() => {
    if (unchanged || local) return
    let alive = true
    const tm = window.setTimeout(() => {
      backend.emailAvailable(email)
        .then((ok) => { if (alive) setRemote({ email, state: ok ? 'free' : 'taken' }) })
        .catch(() => { if (alive) setRemote({ email, state: 'error' }) })
    }, delay)
    return () => { alive = false; window.clearTimeout(tm) }
  }, [email, unchanged, local, delay])
  if (unchanged) return null
  if (local) return local
  return remote?.email === email ? remote.state : 'checking'
}
