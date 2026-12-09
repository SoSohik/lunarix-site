import type { Plan, SubscriptionStatus } from './api/types'

export type StatusKind = 'lifetime' | 'active' | 'none'

export function statusKind(s: SubscriptionStatus | null | undefined): StatusKind {
  if (!s) return 'none'
  if (s.days_left === -1) return 'lifetime'
  if (s.active && s.days_left > 0) return 'active'
  return 'none'
}

/** Same rule as the DB: whole days, rounded up, time tracked to the second. */
export function daysLeft(expiresAt: string | null, now: Date = new Date()): number {
  if (expiresAt === null) return -1
  const ms = new Date(expiresAt).getTime() - now.getTime()
  return ms > 0 ? Math.ceil(ms / 86_400_000) : 0
}

export function sortPlans(plans: Plan[]): Plan[] {
  return [...plans].sort((a, b) => a.sort - b.sort)
}

const LOCALES = { ua: 'uk-UA', en: 'en-US', ru: 'ru-RU' } as const

/** null price (not decided yet) renders as an em dash. */
export function formatPrice(price: number | null | undefined, lang: keyof typeof LOCALES): string {
  if (price === null || price === undefined || Number.isNaN(price)) return '—'
  return new Intl.NumberFormat(LOCALES[lang], {
    style: 'currency',
    currency: 'UAH',
    maximumFractionDigits: 0,
  }).format(price)
}

export function normalizeKey(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, '')
}

export type RedeemMessage =
  | { kind: 'ok'; key: 'cab.redeemOk' }
  | { kind: 'err'; key: 'cab.err.invalid_or_used_key' | 'cab.err.generic' }
  | { kind: 'err'; key: 'cab.err.rate_limited'; n: number }

/** redeem_key never throws for a bad code: it returns data.error. Check it before any success. */
export function redeemMessage(r: Pick<SubscriptionStatus, 'error' | 'retry_after_seconds'>): RedeemMessage {
  if (r.error === 'rate_limited') return { kind: 'err', key: 'cab.err.rate_limited', n: r.retry_after_seconds ?? 60 }
  if (r.error === 'invalid_or_used_key') return { kind: 'err', key: 'cab.err.invalid_or_used_key' }
  if (r.error) return { kind: 'err', key: 'cab.err.generic' }
  return { kind: 'ok', key: 'cab.redeemOk' }
}
