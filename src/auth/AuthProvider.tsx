import { useEffect, useState, type ReactNode } from 'react'
import { backend } from '../lib/api'
import type { User } from '../lib/api/types'
import { AuthContext } from './context'

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: User | null; ready: boolean }>({ user: null, ready: false })
  useEffect(() => {
    let alive = true
    backend.getUser().then((user) => { if (alive) setState({ user, ready: true }) })
    const off = backend.onAuthChange((user) => setState({ user, ready: true }))
    return () => { alive = false; off() }
  }, [])
  return <AuthContext.Provider value={state}>{children}</AuthContext.Provider>
}
