import { createLauncherChat } from './chat'
import { createClient, type User as SbUser } from '@supabase/supabase-js'
import { createLauncherCosmetics } from './cosmetics'
import { createLauncherSocial, createSupabaseSocial } from './social'
import type { AuthResult, Backend, Ban, CodeError, CodeResult, EmailResult, PasswordResult, Plan, Profile, SubscriptionStatus, User, UsernameResult } from './types'

const toUser = (u: SbUser | null | undefined): User | null =>
  u ? { id: u.id, email: u.email ?? '', username: (u.user_metadata?.username as string | undefined) ?? '' } : null

const authError = (msg: string): string => {
  const m = msg.toLowerCase()
  if (m.includes('invalid login')) return 'invalid_credentials'
  if (m.includes('already registered')) return 'user_exists'
  if (m.includes('password')) return 'weak_password'
  if (m.includes('email not confirmed')) return 'email_not_confirmed'
  return 'generic'
}

const codeError = (msg: string | undefined, status?: number): CodeError => {
  const m = (msg ?? '').toLowerCase()
  if (status === 429 || m.includes('rate') || m.includes('seconds')) return 'rate_limited'
  if (m.includes('expired')) return 'expired'
  if (m.includes('invalid') || m.includes('token') || m.includes('code')) return 'invalid_code'
  return 'generic'
}
const rpcCode = (data: unknown): CodeResult => {
  const r = (data ?? {}) as { ok?: boolean; error?: string; retry_after_seconds?: number }
  if (r.ok) return { ok: true }
  const known: CodeError[] = ['invalid_code', 'expired', 'too_many_attempts', 'rate_limited', 'not_configured', 'totp_enabled', 'second_factor_required']
  return { ok: false, error: known.includes(r.error as CodeError) ? (r.error as CodeError) : 'generic', retry_after_seconds: r.retry_after_seconds }
}

interface ProfileRow { username: string | null; display_name: string | null; bio: string | null; avatar_path: string | null; updated_at: string | null }

/** Real backend: Supabase Auth (same users as the launcher) + RPCs from CONTRACT.md. */
export function createSupabaseBackend(url: string, anonKey: string, siteUrl: string): Backend {
  const sb = createClient(url, anonKey, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true } })
  const AVATARS = 'avatars'
  const view = (r: ProfileRow): Profile => ({
    username: r.username, display_name: r.display_name, bio: r.bio ?? '',
    avatar_url: r.avatar_path
      ? `${sb.storage.from(AVATARS).getPublicUrl(r.avatar_path).data.publicUrl}?v=${encodeURIComponent(r.updated_at ?? '')}`
      : null,
  })
  // Released launcher/game builds use the public anon role on friend_requests and cloud_configs.
  // This second client sends exactly that (no user JWT), so the site reads and writes the same rows.
  const launcherDb = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'lunarix-launcher-shared' } })
  /** The signed-in account's community name: its profile handle, else the signup name the launcher shows. */
  const myName = async () => {
    const { data } = await sb.auth.getSession()
    const user = data.session?.user
    if (!user) throw new Error('not_authenticated')
    const { data: profile } = await sb.rpc('my_profile')
    const handle = (profile as { username?: unknown } | null)?.username
    if (typeof handle === 'string' && handle.trim()) return handle.trim()
    const meta = user.user_metadata?.username
    return typeof meta === 'string' ? meta.trim() : ''
  }
  const avatarUrl = (path: string) => sb.storage.from('avatars').getPublicUrl(path).data.publicUrl
  const uid = async () => {
    const { data } = await sb.auth.getSession()
    const id = data.session?.user.id
    if (!id) throw new Error('not_authenticated')
    return id
  }
  const patchProfile = async (patch: Partial<Pick<ProfileRow, 'display_name' | 'bio' | 'avatar_path'>>) => {
    const id = await uid()
    const { data, error } = await sb.from('profiles').update(patch).eq('user_id', id)
      .select('username,display_name,bio,avatar_path,updated_at').single()
    if (error) throw error
    return view(data as ProfileRow)
  }
  return {
    ...createSupabaseSocial(sb, createLauncherSocial(launcherDb, myName, avatarUrl)),
    ...createLauncherChat(launcherDb, myName),
    ...createLauncherCosmetics(launcherDb, myName),
    mock: false,
    async getUser() { const { data } = await sb.auth.getSession(); return toUser(data.session?.user) },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, session) => cb(toUser(session?.user)))
      return () => data.subscription.unsubscribe()
    },
    async signIn(email, password): Promise<AuthResult> {
      const { data, error } = await sb.auth.signInWithPassword({ email: email.trim(), password })
      return error ? { ok: false, error: authError(error.message) } : { ok: true, user: toUser(data.user) }
    },
    async signUp(email, password, username): Promise<AuthResult> {
      const { data, error } = await sb.auth.signUp({
        email: email.trim(), password,
        options: { data: { username: username.trim() }, emailRedirectTo: siteUrl },
      })
      if (error) return { ok: false, error: authError(error.message) }
      return { ok: true, user: toUser(data.user), needsConfirm: !data.session }
    },
    async signOut() { await sb.auth.signOut() },
    async getPlans() {
      const { data, error } = await sb.from('plans').select('id,days,price_uah,sort').order('sort')
      if (error) throw error
      return (data ?? []) as Plan[]
    },
    async mySubscription() {
      const { data, error } = await sb.rpc('my_subscription')
      if (error) throw error
      return data as SubscriptionStatus
    },
    async redeemKey(code) {
      const { data, error } = await sb.rpc('redeem_key', { p_code: code })
      if (error) throw error
      return data as SubscriptionStatus
    },
    async createCheckout(plan) {
      // Placeholder until a payment provider is chosen: any error or missing url = "coming soon".
      try {
        const { data, error } = await sb.functions.invoke('create-checkout', { body: { plan } })
        const url = (data as { url?: unknown } | null)?.url
        if (error || typeof url !== 'string' || !url.startsWith('https://')) return { kind: 'soon' }
        return { kind: 'redirect', url }
      } catch {
        return { kind: 'soon' }
      }
    },
    async getProfile() {
      const { data, error } = await sb.rpc('my_profile')
      if (error) throw error
      return view(data as ProfileRow)
    },
    async usernameAvailable(username) {
      const { data, error } = await sb.rpc('username_available', { p_username: username.trim() })
      if (error) throw error
      return data === true
    },
    async setUsername(username): Promise<UsernameResult> {
      const { data, error } = await sb.rpc('set_username', { p_username: username.trim() })
      if (error) return { ok: false, error: 'generic' }
      const r = data as { ok?: boolean; username?: string; error?: string }
      if (r.error === 'username_taken' || r.error === 'invalid_username') return { ok: false, error: r.error }
      if (!r.ok || !r.username) return { ok: false, error: 'generic' }
      // The RPC mirrors the name into user_metadata; refresh so the session (and the header) see it.
      await sb.auth.refreshSession()
      return { ok: true, username: r.username }
    },
    async updateProfile(patch) { return patchProfile(patch) },
    async uploadAvatar(png) {
      const path = `${await uid()}/avatar.png`
      const { error } = await sb.storage.from(AVATARS).upload(path, png, { upsert: true, contentType: 'image/png', cacheControl: '60' })
      if (error) throw error
      return patchProfile({ avatar_path: path })
    },
    async myBan() {
      const { data, error } = await sb.rpc('my_active_ban')
      // Not deployed yet / unreachable: the UI does not lock anyone out on its own;
      // server-side checks (Auth ban, RPCs) stay the real gate.
      if (error) return null
      const row = (Array.isArray(data) ? data[0] : data) as Partial<Ban> | null | undefined
      return row && typeof row === 'object' ? { reason: row.reason ?? null, banned_until: row.banned_until ?? null } : null
    },
    async emailAvailable(email) {
      const { data, error } = await sb.rpc('email_available', { p_email: email.trim() })
      if (error) throw error
      return data === true
    },
    async changeEmail(email): Promise<EmailResult> {
      const next = email.trim().toLowerCase()
      const { data, error } = await sb.auth.updateUser({ email: next }, { emailRedirectTo: siteUrl })
      if (error) {
        const m = error.message.toLowerCase()
        if (m.includes('already') || m.includes('exists')) return { ok: false, error: 'email_taken' }
        if (m.includes('invalid') || m.includes('valid email')) return { ok: false, error: 'invalid_email' }
        return { ok: false, error: 'generic' }
      }
      // With email autoconfirm on (the planned config) the address switches at once.
      return { ok: true, needsConfirm: (data.user?.email ?? '').toLowerCase() !== next }
    },
    async changePassword(password): Promise<PasswordResult> {
      const { error } = await sb.auth.updateUser({ password })
      if (!error) return { ok: true }
      const m = error.message.toLowerCase()
      if (m.includes('different')) return { ok: false, error: 'same_password' }
      if (m.includes('password')) return { ok: false, error: 'weak_password' }
      return { ok: false, error: 'generic' }
    },
    async verifySignupCode(email, code): Promise<AuthResult> {
      const e = email.trim()
      let r = await sb.auth.verifyOtp({ email: e, token: code.trim(), type: 'email' })
      if (r.error) r = await sb.auth.verifyOtp({ email: e, token: code.trim(), type: 'signup' })
      if (r.error) return { ok: false, error: codeError(r.error.message, r.error.status) }
      return { ok: true, user: toUser(r.data.user) }
    },
    async resendSignupCode(email) {
      const { error } = await sb.auth.resend({ type: 'signup', email: email.trim(), options: { emailRedirectTo: siteUrl } })
      return error ? { ok: false, error: codeError(error.message, error.status) } : { ok: true }
    },
    async confirmEmailChange(email, code) {
      const { error } = await sb.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: 'email_change' })
      return error ? { ok: false, error: codeError(error.message, error.status) } : { ok: true }
    },
    async resendEmailChange(email) {
      const { error } = await sb.auth.resend({ type: 'email_change', email: email.trim().toLowerCase() })
      return error ? { ok: false, error: codeError(error.message, error.status) } : { ok: true }
    },
    async twoFactorState() {
      const { data, error } = await sb.rpc('my_2fa_state')
      if (!error && data) return data as { totp: boolean; email: boolean; satisfied: boolean }
      // RPC not deployed yet: native MFA only.
      const { data: aal } = await sb.auth.mfa.getAuthenticatorAssuranceLevel()
      const totp = aal?.nextLevel === 'aal2'
      return { totp, email: false, satisfied: !totp || aal?.currentLevel === 'aal2' }
    },
    async verifyTotp(code) {
      const { data } = await sb.auth.mfa.listFactors()
      const f = data?.totp.find((x) => x.status === 'verified')
      if (!f) return { ok: false, error: 'generic' }
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: code.trim() })
      return error ? { ok: false, error: codeError(error.message, error.status) } : { ok: true }
    },
    async enrollTotp() {
      const { data: list } = await sb.auth.mfa.listFactors()
      for (const f of list?.all ?? []) {
        if (f.factor_type === 'totp' && f.status !== 'verified') await sb.auth.mfa.unenroll({ factorId: f.id })
      }
      const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Lunarix ${Date.now()}` })
      if (error || !data) throw error ?? new Error('enroll')
      return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret }
    },
    async confirmTotp(factorId, code) {
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.trim() })
      return error ? { ok: false, error: codeError(error.message, error.status) } : { ok: true }
    },
    async disableTotp() {
      const { data } = await sb.auth.mfa.listFactors()
      for (const f of data?.totp ?? []) {
        const { error } = await sb.auth.mfa.unenroll({ factorId: f.id })
        if (error) return { ok: false, error: 'second_factor_required' }
      }
      await sb.auth.refreshSession()
      return { ok: true }
    },
    async sendEmailCode() {
      const { data, error } = await sb.functions.invoke('email-2fa', { body: {} })
      if (!error) return rpcCode(data)
      const res = (error as { context?: unknown }).context
      if (res instanceof Response) {
        try { return rpcCode(await res.json()) } catch { /* fall through */ }
      }
      return { ok: false, error: 'not_configured' }
    },
    async verifyEmailCode(code, enable) {
      const { data, error } = await sb.rpc('verify_email_2fa', { p_code: code.trim(), p_enable: enable })
      return error ? { ok: false, error: 'generic' } : rpcCode(data)
    },
    async disableEmail2fa() {
      const { data, error } = await sb.rpc('set_email_2fa', { p_enabled: false })
      return error ? { ok: false, error: 'generic' } : rpcCode(data)
    },
    async removeAvatar() {
      const path = `${await uid()}/avatar.png`
      const p = await patchProfile({ avatar_path: null })
      await sb.storage.from(AVATARS).remove([path])
      return p
    },
  }
}
