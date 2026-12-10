import type { ChatBackend } from './chat'
import type { ContentBackend } from './content'
import type { CosmeticsBackend } from './cosmetics'
import type { SocialBackend } from './social'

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

/** Row of public.profiles as the site shows it (same data the launcher reads). */
export interface Profile {
  /** Unique handle, 3-16 of A-Z a-z 0-9 _ ; null until the user picks one. */
  username: string | null
  /** Free nickname shown in the launcher and the game; null = use username. */
  display_name: string | null
  bio: string
  /** Public URL with a cache-busting version, or null. */
  avatar_url: string | null
}

export type UsernameResult = { ok: true; username: string } | { ok: false; error: 'username_taken' | 'invalid_username' | 'generic' }

/** The caller's active ban (public.my_active_ban(), owned by lunarix-admin). banned_until null = forever. */
export interface Ban { reason: string | null; banned_until: string | null }

export type EmailResult = { ok: true; needsConfirm: boolean } | { ok: false; error: 'email_taken' | 'invalid_email' | 'generic' }
export type PasswordResult = { ok: true } | { ok: false; error: 'weak_password' | 'same_password' | 'generic' }

export type CodeError = 'invalid_code' | 'expired' | 'too_many_attempts' | 'rate_limited' | 'not_configured' | 'totp_enabled' | 'second_factor_required' | 'generic'
export type CodeResult = { ok: true } | { ok: false; error: CodeError; retry_after_seconds?: number }
/** public.my_2fa_state(): which second factor is on and whether this session passed it. */
export interface TwoFactorState { totp: boolean; email: boolean; satisfied: boolean }
export interface TotpEnrollment { factorId: string; qr: string; secret: string }

export type CheckoutResult = { kind: 'redirect'; url: string } | { kind: 'soon' }

export type AuthResult =
  | { ok: true; user: User | null; needsConfirm?: boolean }
  | { ok: false; error: string }

/**
 * Everything the site needs from the backend. Identity (signIn/signUp/session)
 * sits behind this one interface so a different login model is a small swap.
 */
export interface Backend extends SocialBackend, ChatBackend, ContentBackend, CosmeticsBackend {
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
  /** Own profile (created empty if missing). */
  getProfile(): Promise<Profile>
  /** Live check; the caller's own current name counts as free. */
  usernameAvailable(username: string): Promise<boolean>
  setUsername(username: string): Promise<UsernameResult>
  updateProfile(patch: { display_name: string | null; bio: string }): Promise<Profile>
  /** png = the already cropped 256x256 PNG. */
  uploadAvatar(png: Blob): Promise<Profile>
  removeAvatar(): Promise<Profile>
  /** Active ban of the signed-in user, or null. */
  myBan(): Promise<Ban | null>
  /** Signed-in only; the caller's own address counts as free. */
  emailAvailable(email: string): Promise<boolean>
  changeEmail(email: string): Promise<EmailResult>
  changePassword(password: string): Promise<PasswordResult>
  /** Signup confirmation by the 6-digit email code; signs in on success. */
  verifySignupCode(email: string, code: string): Promise<AuthResult>
  resendSignupCode(email: string): Promise<CodeResult>
  /** Email change confirmed by the code sent to the new address. */
  confirmEmailChange(email: string, code: string): Promise<CodeResult>
  resendEmailChange(email: string): Promise<CodeResult>
  twoFactorState(): Promise<TwoFactorState>
  /** Login step: code from the authenticator app (raises the session to aal2). */
  verifyTotp(code: string): Promise<CodeResult>
  enrollTotp(): Promise<TotpEnrollment>
  confirmTotp(factorId: string, code: string): Promise<CodeResult>
  disableTotp(): Promise<CodeResult>
  /** Email 2FA: send a login code to the account email (email-2fa Edge Function). */
  sendEmailCode(): Promise<CodeResult>
  verifyEmailCode(code: string, enable: boolean): Promise<CodeResult>
  disableEmail2fa(): Promise<CodeResult>
}
