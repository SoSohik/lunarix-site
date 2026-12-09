/** Shape returned by my_subscription() and redeem_key() (CONTRACT.md). */
export interface SubscriptionStatus {
  active: boolean
  plan: string | null
  /** -1 = forever, N > 0 = whole days left, 0 = none/expired. */
  days_left: number
  expires_at: string | null
  /** redeem_key only: set instead of throwing for a bad code. */
  error?: 'invalid_or_used_key' | 'rate_limited' | string
  retry_after_seconds?: number
}

/** Row of public.plans: prices are config, never hard-coded in the UI. */
export interface Plan {
  id: string
  days: number | null
  price_uah: number | null
  sort: number
}

export interface User {
  id: string
  email: string
  username: string
}

export type CheckoutResult = { kind: 'redirect'; url: string } | { kind: 'soon' }

export type AuthResult =
  | { ok: true; user: User | null; needsConfirm?: boolean }
  | { ok: false; error: string }

/**
 * Everything the site needs from the backend. Identity (signIn/signUp/session)
 * sits behind this one interface so a different login model is a small swap.
 */
export interface Backend {
  mock: boolean
  getUser(): Promise<User | null>
  onAuthChange(cb: (user: User | null) => void): () => void
  signIn(email: string, password: string): Promise<AuthResult>
  signUp(email: string, password: string, username: string): Promise<AuthResult>
  signOut(): Promise<void>
  getPlans(): Promise<Plan[]>
  mySubscription(): Promise<SubscriptionStatus>
  redeemKey(code: string): Promise<SubscriptionStatus>
  createCheckout(plan: string): Promise<CheckoutResult>
}
