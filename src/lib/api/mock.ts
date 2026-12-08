import { daysLeft } from '../subscription'
import type { AuthResult, Backend, Plan, SubscriptionStatus, User } from './types'

/**
 * Demo backend for previews (no Supabase env). State lives in localStorage.
 * Demo keys: DEMO-30D, DEMO-90D, DEMO-180D, DEMO-365D, DEMO-LIFETIME (each once).
 */
export const MOCK_PLANS: Plan[] = [
  { id: '30d', days: 30, price_uah: null, sort: 1 },
  { id: '90d', days: 90, price_uah: null, sort: 2 },
  { id: '180d', days: 180, price_uah: null, sort: 3 },
  { id: '365d', days: 365, price_uah: null, sort: 4 },
  { id: 'lifetime', days: null, price_uah: null, sort: 5 },
]

interface MockUser extends User { password: string }
interface MockSub { plan: string; expires_at: string | null }
interface MockState {
  users: MockUser[]
  session: string | null
  subs: Record<string, MockSub>
  usedKeys: string[]
  fails: number[]
}

export interface Store { get(): string | null; set(v: string): void }

const KEY = 'lunarix.mock.v1'
const browserStore: Store = {
  get: () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)),
  set: (v) => { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, v) },
}

export function createMockBackend(store: Store = browserStore, now: () => Date = () => new Date()): Backend {
  const empty = (): MockState => ({ users: [], session: null, subs: {}, usedKeys: [], fails: [] })
  const load = (): MockState => {
    try { return { ...empty(), ...JSON.parse(store.get() ?? '{}') } } catch { return empty() }
  }
  const save = (s: MockState) => store.set(JSON.stringify(s))
  const listeners = new Set<(u: User | null) => void>()
  const pub = (u: MockUser | undefined): User | null => (u ? { id: u.id, email: u.email, username: u.username } : null)
  const current = (s: MockState) => s.users.find((u) => u.id === s.session)
  const emit = () => { const u = pub(current(load())); listeners.forEach((cb) => cb(u)) }

  const status = (sub: MockSub | undefined): SubscriptionStatus => {
    if (!sub) return { active: false, plan: null, days_left: 0, expires_at: null }
    const d = daysLeft(sub.expires_at, now())
    return { active: d !== 0, plan: sub.plan, days_left: d, expires_at: sub.expires_at }
  }

  return {
    mock: true,
    async getUser() { return pub(current(load())) },
    onAuthChange(cb) { listeners.add(cb); return () => { listeners.delete(cb) } },
    async signIn(email, password): Promise<AuthResult> {
      const s = load()
      const u = s.users.find((x) => x.email === email.trim().toLowerCase())
      if (!u || u.password !== password) return { ok: false, error: 'invalid_credentials' }
      s.session = u.id; save(s); emit()
      return { ok: true, user: pub(u) }
    },
    async signUp(email, password, username): Promise<AuthResult> {
      const s = load()
      const e = email.trim().toLowerCase()
      if (s.users.some((x) => x.email === e)) return { ok: false, error: 'user_exists' }
      if (password.length < 6) return { ok: false, error: 'weak_password' }
      const u: MockUser = { id: `mock-${s.users.length + 1}`, email: e, username: username.trim() || 'Player', password }
      s.users.push(u); s.session = u.id; save(s); emit()
      return { ok: true, user: pub(u) }
    },
    async signOut() { const s = load(); s.session = null; save(s); emit() },
    async getPlans() { return MOCK_PLANS },
    async mySubscription() { const s = load(); const u = current(s); return status(u && s.subs[u.id]) },
    async redeemKey(raw) {
      const s = load(); const u = current(s)
      if (!u) throw new Error('not_authenticated')
      const t = now().getTime()
      s.fails = s.fails.filter((f) => t - f < 60_000)
      if (s.fails.length >= 5) {
        save(s)
        return { ...status(s.subs[u.id]), error: 'rate_limited', retry_after_seconds: Math.ceil((60_000 - (t - s.fails[0])) / 1000) }
      }
      const code = raw.trim().toUpperCase()
      const m = /^DEMO-(30D|90D|180D|365D|LIFETIME)$/.exec(code)
      const plan = m && MOCK_PLANS.find((p) => p.id === m[1].toLowerCase())
      if (!plan || s.usedKeys.includes(code)) {
        s.fails.push(t); save(s)
        return { ...status(s.subs[u.id]), error: 'invalid_or_used_key' }
      }
      const prev = s.subs[u.id]
      let expires: string | null
      if (plan.days === null || (prev && prev.expires_at === null)) expires = null
      else {
        const base = Math.max(t, prev?.expires_at ? new Date(prev.expires_at).getTime() : 0)
        expires = new Date(base + plan.days * 86_400_000).toISOString()
      }
      s.subs[u.id] = { plan: expires === null ? 'lifetime' : plan.id, expires_at: expires }
      s.usedKeys.push(code); save(s)
      return status(s.subs[u.id])
    },
    async createCheckout() { return { kind: 'soon' } },
  }
}
