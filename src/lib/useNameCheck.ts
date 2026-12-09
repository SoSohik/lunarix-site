import { useEffect, useState } from 'react'
import { backend } from './api'
import { localNameCheck, type NameCheck } from './profile'

/** Live username availability: local rules first, then a debounced server check. */
export function useNameCheck(input: string, current: string | null, delay = 350): NameCheck | null {
  const name = input.trim()
  const unchanged = name === (current ?? '')
  const local = unchanged ? (current ? 'same' : null) : localNameCheck(name, current)
  const [remote, setRemote] = useState<{ name: string; state: NameCheck } | null>(null)
  useEffect(() => {
    if (unchanged || local) return
    let alive = true
    const tm = window.setTimeout(() => {
      backend.usernameAvailable(name)
        .then((ok) => { if (alive) setRemote({ name, state: ok ? 'free' : 'taken' }) })
        .catch(() => { if (alive) setRemote({ name, state: 'error' }) })
    }, delay)
    return () => { alive = false; window.clearTimeout(tm) }
  }, [name, unchanged, local, delay])
  if (unchanged || local) return local
  return remote?.name === name ? remote.state : 'checking'
}
