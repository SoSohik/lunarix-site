import { createClient, type User as SbUser } from '@supabase/supabase-js'
import type { AuthResult, Backend, Plan, SubscriptionStatus, User } from './types'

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

/** Real backend: Supabase Auth (same users as the launcher) + RPCs from CONTRACT.md. */
export function createSupabaseBackend(url: string, anonKey: string, siteUrl: string): Backend {
  const sb = createClient(url, anonKey, { auth: { flowType: 'pkce', persistSession: true, detectSessionInUrl: true } })
  return {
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
  }
}
