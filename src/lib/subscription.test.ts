import { describe, expect, it } from 'vitest'
import { daysLeft, formatPrice, normalizeKey, redeemMessage, sortPlans, statusKind } from './subscription'

describe('statusKind', () => {
  it('maps -1 to lifetime, positive days to active, else none', () => {
    expect(statusKind({ active: true, plan: 'lifetime', days_left: -1, expires_at: null })).toBe('lifetime')
    expect(statusKind({ active: true, plan: '30d', days_left: 12, expires_at: '2030-01-01T00:00:00Z' })).toBe('active')
    expect(statusKind({ active: false, plan: '30d', days_left: 0, expires_at: '2020-01-01T00:00:00Z' })).toBe('none')
    expect(statusKind(null)).toBe('none')
  })
})

describe('daysLeft', () => {
  const now = new Date('2026-12-08T12:00:00Z')
  it('rounds partial days up and clamps at 0', () => {
    expect(daysLeft('2026-12-08T13:00:00Z', now)).toBe(1)
    expect(daysLeft('2026-12-10T12:00:00Z', now)).toBe(2)
    expect(daysLeft('2026-12-10T12:00:01Z', now)).toBe(3)
    expect(daysLeft('2026-12-01T00:00:00Z', now)).toBe(0)
  })
  it('null expiry is forever', () => expect(daysLeft(null, now)).toBe(-1))
})

describe('formatPrice', () => {
  it('shows an em dash when the price is not set', () => {
    expect(formatPrice(null, 'ua')).toBe('—')
    expect(formatPrice(undefined, 'en')).toBe('—')
  })
  it('formats UAH', () => expect(formatPrice(199, 'en')).toContain('199'))
})

describe('helpers', () => {
  it('sorts plans by sort', () => {
    const p = sortPlans([{ id: 'b', days: 1, price_uah: null, sort: 2 }, { id: 'a', days: 1, price_uah: null, sort: 1 }])
    expect(p.map((x) => x.id)).toEqual(['a', 'b'])
  })
  it('normalizes keys', () => expect(normalizeKey('  demo-30d ')).toBe('DEMO-30D'))
})

describe('redeemMessage', () => {
  it('never reports success when data.error is set', () => {
    expect(redeemMessage({ error: 'invalid_or_used_key' })).toEqual({ kind: 'err', key: 'cab.err.invalid_or_used_key' })
    expect(redeemMessage({ error: 'rate_limited', retry_after_seconds: 42 })).toEqual({ kind: 'err', key: 'cab.err.rate_limited', n: 42 })
    expect(redeemMessage({ error: 'something_new' })).toEqual({ kind: 'err', key: 'cab.err.generic' })
    expect(redeemMessage({})).toEqual({ kind: 'ok', key: 'cab.redeemOk' })
  })
})
