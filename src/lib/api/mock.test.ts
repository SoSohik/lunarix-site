import { describe, expect, it } from 'vitest'
import { createMockBackend, type Store } from './mock'

const memStore = (): Store => { let v: string | null = null; return { get: () => v, set: (s) => { v = s } } }

describe('mock backend', () => {
  it('signs up with no subscription, redeems keys once, extends and goes lifetime', async () => {
    let t = new Date('2026-12-08T00:00:00Z')
    const b = createMockBackend(memStore(), () => t)
    expect((await b.signUp('a@b.c', 'secret1', 'Steve')).ok).toBe(true)
    expect((await b.mySubscription()).days_left).toBe(0)

    const r1 = await b.redeemKey('DEMO-30D')
    expect(r1).toMatchObject({ active: true, plan: '30d', days_left: 30 })
    expect((await b.redeemKey('DEMO-30D')).error).toBe('invalid_or_used_key')
    expect((await b.redeemKey('DEMO-90D')).days_left).toBe(120)

    t = new Date('2026-12-09T01:00:00Z')
    expect((await b.mySubscription()).days_left).toBe(119)

    const r3 = await b.redeemKey('DEMO-LIFETIME')
    expect(r3).toMatchObject({ active: true, plan: 'lifetime', days_left: -1, expires_at: null })
  })

  it('rate-limits repeated bad codes', async () => {
    const b = createMockBackend(memStore(), () => new Date('2026-12-08T00:00:00Z'))
    await b.signUp('x@y.z', 'secret1', 'Alex')
    for (let i = 0; i < 5; i++) expect((await b.redeemKey(`BAD-${i}`)).error).toBe('invalid_or_used_key')
    const r = await b.redeemKey('DEMO-30D')
    expect(r.error).toBe('rate_limited')
    expect(r.retry_after_seconds).toBeGreaterThan(0)
  })

  it('rejects wrong password', async () => {
    const b = createMockBackend(memStore())
    await b.signUp('q@w.e', 'secret1', 'Q')
    await b.signOut()
    expect(await b.signIn('q@w.e', 'nope')).toEqual({ ok: false, error: 'invalid_credentials' })
    expect((await b.signIn('Q@W.E', 'secret1')).ok).toBe(true)
  })
})
