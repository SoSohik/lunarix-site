import { createMockChat } from './chat'
import { checkOutfit, clientItemId, gameLoadout, toLoadout, type GameLoadout } from './cosmetics'
import { CLIENT_COSMETICS } from '../../data/clientCosmetics'
import { daysLeft } from '../subscription'
import { validEmail, validUsername } from '../profile'
import { createMockSocial, type MockSocialState } from './mockSocial'
import type { AuthResult, Backend, Plan, Profile, SubscriptionStatus, User } from './types'

/**
 * Demo backend for previews (no Supabase env). State lives in localStorage.
 * Demo keys: DEMO-30D, DEMO-90D, DEMO-180D, DEMO-365D, DEMO-LIFETIME (each once).
 * Demo bans: any email ending in @banned.demo (7 days) or @banned-forever.demo.
 * Demo codes (signup, email change, 2FA app or email): always 123456.
 */
export const MOCK_PLANS: Plan[] = [
  { id: '30d', days: 30, price_uah: null, sort: 1 },
  { id: '90d', days: 90, price_uah: null, sort: 2 },
  { id: '180d', days: 180, price_uah: null, sort: 3 },
  { id: '365d', days: 365, price_uah: null, sort: 4 },
  { id: 'lifetime', days: null, price_uah: null, sort: 5 },
]

interface MockUser extends User { password: string; confirmed?: boolean; pendingEmail?: string; totp?: boolean; email2fa?: boolean }
export const DEMO_CODE = '123456'
interface MockSub { plan: string; expires_at: string | null }
interface MockProfile { username: string | null; display_name: string | null; bio: string; avatar: string | null; v: number }
interface MockState {
  cosmetics?: Record<string, { worn: GameLoadout; revision: number }>
  social?: MockSocialState
  users: MockUser[]
  session: string | null
  subs: Record<string, MockSub>
  usedKeys: string[]
  fails: number[]
  profiles: Record<string, MockProfile>
  /** This browser session passed 2FA. */
  mfaOk?: boolean
}

export interface Store { get(): string | null; set(v: string): void }

const KEY = 'lunarix.mock.v1'
const browserStore: Store = {
  get: () => (typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY)),
  set: (v) => { if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, v) },
}

export function createMockBackend(store: Store = browserStore, now: () => Date = () => new Date()): Backend {
  const empty = (): MockState => ({ users: [], session: null, subs: {}, usedKeys: [], fails: [], profiles: {} })
  const load = (): MockState => {
    try { return { ...empty(), ...JSON.parse(store.get() ?? '{}') } } catch { return empty() }
  }
  const save = (s: MockState) => store.set(JSON.stringify(s))
  const listeners = new Set<(u: User | null) => void>()
  const pub = (u: MockUser | undefined): User | null => (u ? { id: u.id, email: u.email, username: u.username } : null)
  const current = (s: MockState) => s.users.find((u) => u.id === s.session)
  const emit = () => { const u = pub(current(load())); listeners.forEach((cb) => cb(u)) }

  const taken = (s: MockState, name: string, self: string) =>
    Object.entries(s.profiles).some(([id, p]) => id !== self && p.username?.toLowerCase() === name.toLowerCase())
  const me = (s: MockState) => {
    const u = current(s)
    if (!u) throw new Error('not_authenticated')
    s.profiles[u.id] ??= { username: null, display_name: null, bio: '', avatar: null, v: 0 }
    return { u, p: s.profiles[u.id] }
  }
  const view = (p: MockProfile): Profile => ({ username: p.username, display_name: p.display_name, bio: p.bio, avatar_url: p.avatar })
  /** Demo avatars live in localStorage as data URLs. */
  const toDataUrl = (b: Blob) => new Promise<string>((res, rej) => {
    if (typeof FileReader === 'undefined') { b.arrayBuffer().then((a) => res(`data:image/png;base64,${btoa(String.fromCharCode(...new Uint8Array(a)))}`), rej); return }
    const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = () => rej(r.error); r.readAsDataURL(b)
  })

  const status = (sub: MockSub | undefined): SubscriptionStatus => {
    if (!sub) return { active: false, plan: null, days_left: 0, expires_at: null }
    const d = daysLeft(sub.expires_at, now())
    return { active: d !== 0, plan: sub.plan, days_left: d, expires_at: sub.expires_at }
  }

  return {
    ...createMockSocial({
      authorize: () => {
        const s = load(), { u, p } = me(s)
        if ((u.totp || u.email2fa) && !s.mfaOk) throw new Error('second_factor_required')
        return p.username ?? ''
      },
      players: () => Object.values(load().profiles).filter((p) => !!p.username).map((p) => ({
        username: p.username!, display_name: p.display_name, bio: p.bio, avatar_url: p.avatar,
      })),
      read: () => load().social ?? { requests: [], sequence: 0 },
      write: (social) => { const s = load(); s.social = social; save(s) },
    }),
    ...createMockChat(() => {
      const s = load(), u = current(s)
      if (!u) return null
      if ((u.totp || u.email2fa) && !s.mfaOk) throw new Error('second_factor_required')
      const name = s.profiles[u.id]?.username
      if (!name) throw new Error('profile_required')
      return { id: u.id, username: name }
    }),
    // Demo loadout in this browser only, same rules as the launcher-shared store.
    async cosmeticsOverview() {
      const s = load(), { u } = me(s), row = s.cosmetics?.[u.id] ?? { worn: {}, revision: 0 }
      return toLoadout(gameLoadout(row.worn), row.revision)
    },
    async equipCosmetic(_owner, type, itemId, revision) {
      const s = load(), { u } = me(s), row = s.cosmetics?.[u.id] ?? { worn: {}, revision: 0 }
      if (row.revision !== revision) throw new Error('stale_revision')
      const worn = { ...gameLoadout(row.worn) }
      if (itemId === null) delete worn[type]
      else {
        const item = CLIENT_COSMETICS.find((c) => clientItemId(c.index) === itemId && c.type === type)
        if (!item) throw new Error('invalid_selection')
        worn[type] = item.index
      }
      s.cosmetics ??= {}; s.cosmetics[u.id] = { worn, revision: revision + 1 }; save(s)
      return toLoadout(worn, revision + 1)
    },
    async saveLoadout(_owner, wanted, revision) {
      const s = load(), { u } = me(s), row = s.cosmetics?.[u.id] ?? { worn: {}, revision: 0 }
      if (row.revision !== revision) throw new Error('stale_revision')
      const worn = checkOutfit(wanted, gameLoadout(row.worn))
      s.cosmetics ??= {}; s.cosmetics[u.id] = { worn, revision: revision + 1 }; save(s)
      return toLoadout(worn, revision + 1)
    },
    mock: true,
    async getUser() { return pub(current(load())) },
    onAuthChange(cb) { listeners.add(cb); return () => { listeners.delete(cb) } },
    async signIn(email, password): Promise<AuthResult> {
      const s = load()
      const u = s.users.find((x) => x.email === email.trim().toLowerCase())
      if (!u || u.password !== password) return { ok: false, error: 'invalid_credentials' }
      if (u.confirmed === false) return { ok: false, error: 'email_not_confirmed' }
      s.session = u.id; s.mfaOk = false; save(s); emit()
      return { ok: true, user: pub(u) }
    },
    async signUp(email, password, username): Promise<AuthResult> {
      const s = load()
      const e = email.trim().toLowerCase()
      if (s.users.some((x) => x.email === e)) return { ok: false, error: 'user_exists' }
      if (password.length < 6) return { ok: false, error: 'weak_password' }
      const u: MockUser = { id: `mock-${s.users.length + 1}`, email: e, username: username.trim() || 'Player', password, confirmed: false }
      s.users.push(u)
      // Like the DB signup trigger: keep the name only when it is valid and free.
      const name = username.trim()
      s.profiles[u.id] = { username: validUsername(name) && !taken(s, name, u.id) ? name : null, display_name: null, bio: '', avatar: null, v: 0 }
      save(s)
      // Like Supabase with email confirmation on: no session until the code is entered.
      return { ok: true, user: null, needsConfirm: true }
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
    async getProfile() { const s = load(); const { p } = me(s); save(s); return view(p) },
    async usernameAvailable(name) {
      const s = load(); const u = current(s)
      return validUsername(name) && !taken(s, name.trim(), u?.id ?? '')
    },
    async setUsername(raw) {
      const s = load(); const { u, p } = me(s)
      const name = raw.trim()
      if (!validUsername(name)) return { ok: false, error: 'invalid_username' }
      if (taken(s, name, u.id)) return { ok: false, error: 'username_taken' }
      p.username = name; u.username = name; save(s); emit()
      return { ok: true, username: name }
    },
    async updateProfile(patch) {
      const s = load(); const { p } = me(s)
      p.display_name = patch.display_name; p.bio = patch.bio; save(s)
      return view(p)
    },
    async uploadAvatar(png) {
      if (png.size > 1024 * 1024) throw new Error('avatar_size')
      const url = await toDataUrl(png)
      const s = load(); const { p } = me(s)
      p.avatar = url; p.v += 1; save(s)
      return view(p)
    },
    async myBan() {
      const u = current(load())
      if (!u) return null
      if (u.email.endsWith('@banned-forever.demo')) return { reason: 'Demo: forever ban', banned_until: null }
      if (u.email.endsWith('@banned.demo')) return { reason: 'Demo: temporary ban', banned_until: new Date(now().getTime() + 7 * 86_400_000).toISOString() }
      return null
    },
    async emailAvailable(email) {
      const s = load(); const u = current(s)
      if (!u) throw new Error('not_authenticated')
      const e = email.trim().toLowerCase()
      return validEmail(e) && !s.users.some((x) => x.id !== u.id && x.email === e)
    },
    async changeEmail(email) {
      const s = load(); const { u } = me(s)
      const e = email.trim().toLowerCase()
      if (!validEmail(e)) return { ok: false, error: 'invalid_email' }
      if (s.users.some((x) => x.id !== u.id && x.email === e)) return { ok: false, error: 'email_taken' }
      const row = s.users.find((x) => x.id === u.id)!
      row.pendingEmail = e; save(s)
      return { ok: true, needsConfirm: true }
    },
    async changePassword(password) {
      const s = load(); const { u } = me(s)
      const row = s.users.find((x) => x.id === u.id)!
      if (password.length < 6) return { ok: false, error: 'weak_password' }
      if (password === row.password) return { ok: false, error: 'same_password' }
      row.password = password; save(s)
      return { ok: true }
    },
    async verifySignupCode(email, code) {
      const s = load()
      const u = s.users.find((x) => x.email === email.trim().toLowerCase())
      if (!u || code.trim() !== DEMO_CODE) return { ok: false, error: 'invalid_code' }
      u.confirmed = true; s.session = u.id; s.mfaOk = false; save(s); emit()
      return { ok: true, user: pub(u) }
    },
    async resendSignupCode() { return { ok: true } },
    async confirmEmailChange(email, code) {
      const s = load(); const { u } = me(s)
      const row = s.users.find((x) => x.id === u.id)!
      if (row.pendingEmail !== email.trim().toLowerCase() || code.trim() !== DEMO_CODE) return { ok: false, error: 'invalid_code' }
      if (s.users.some((x) => x.id !== u.id && x.email === row.pendingEmail)) return { ok: false, error: 'generic' }
      row.email = row.pendingEmail; delete row.pendingEmail; save(s); emit()
      return { ok: true }
    },
    async resendEmailChange() { return { ok: true } },
    async twoFactorState() {
      const s = load(); const { u } = me(s)
      const totp = !!u.totp, email = !!u.email2fa
      return { totp, email, satisfied: (!totp && !email) || !!s.mfaOk }
    },
    async verifyTotp(code) {
      const s = load(); me(s)
      if (code.trim() !== DEMO_CODE) return { ok: false, error: 'invalid_code' }
      s.mfaOk = true; save(s); return { ok: true }
    },
    async enrollTotp() {
      // Demo QR: a fixed pattern, not a scannable secret.
      const cells = Array.from({ length: 21 * 21 }, (_, i) => ((i * 7919) % 13 < 6 ? `<rect x="${i % 21}" y="${Math.floor(i / 21)}" width="1" height="1"/>` : '')).join('')
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 25 25"><rect x="-2" y="-2" width="25" height="25" fill="#fff"/><g fill="#141021">${cells}</g></svg>`
      return { factorId: 'demo-factor', qr: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`, secret: 'JBSWY3DPEHPK3PXP' }
    },
    async confirmTotp(_factorId, code) {
      const s = load(); const { u } = me(s)
      if (code.trim() !== DEMO_CODE) return { ok: false, error: 'invalid_code' }
      if (u.email2fa) return { ok: false, error: 'generic' }
      u.totp = true; s.mfaOk = true; save(s); return { ok: true }
    },
    async disableTotp() {
      const s = load(); const { u } = me(s)
      if (u.totp && !s.mfaOk) return { ok: false, error: 'second_factor_required' }
      u.totp = false; save(s); return { ok: true }
    },
    async sendEmailCode() { return { ok: true } },
    async verifyEmailCode(code, enable) {
      const s = load(); const { u } = me(s)
      if (enable && u.totp) return { ok: false, error: 'totp_enabled' }
      if (!enable && !u.email2fa) return { ok: false, error: 'generic' }
      if (code.trim() !== DEMO_CODE) return { ok: false, error: 'invalid_code' }
      if (enable) u.email2fa = true
      s.mfaOk = true; save(s); return { ok: true }
    },
    async disableEmail2fa() {
      const s = load(); const { u } = me(s)
      if (u.email2fa && !s.mfaOk) return { ok: false, error: 'second_factor_required' }
      u.email2fa = false; save(s); return { ok: true }
    },
    async removeAvatar() { const s = load(); const { p } = me(s); p.avatar = null; save(s); return view(p) },
  }
}
