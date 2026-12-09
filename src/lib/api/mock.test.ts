import { describe, expect, it } from 'vitest'
import { createMockBackend, DEMO_CODE, type Store } from './mock'
import type { Backend } from './types'

const memStore = (): Store => { let v: string | null = null; return { get: () => v, set: (s) => { v = s } } }
/** Signup + the emailed code, like the real flow. */
const join = async (b: Backend, email: string, password: string, name: string) => {
  const r = await b.signUp(email, password, name)
  expect(r).toMatchObject({ ok: true, needsConfirm: true })
  expect((await b.verifySignupCode(email, DEMO_CODE)).ok).toBe(true)
}

describe('mock backend', () => {
  it('signs up with no subscription, redeems keys once, extends and goes lifetime', async () => {
    let t = new Date('2026-12-08T00:00:00Z')
    const b = createMockBackend(memStore(), () => t)
    await join(b, 'a@b.c', 'secret1', 'Steve')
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
    await join(b, 'x@y.z', 'secret1', 'Alex')
    for (let i = 0; i < 5; i++) expect((await b.redeemKey(`BAD-${i}`)).error).toBe('invalid_or_used_key')
    const r = await b.redeemKey('DEMO-30D')
    expect(r.error).toBe('rate_limited')
    expect(r.retry_after_seconds).toBeGreaterThan(0)
  })

  it('rejects wrong password', async () => {
    const b = createMockBackend(memStore())
    await join(b, 'q@w.e', 'secret1', 'Q')
    await b.signOut()
    expect(await b.signIn('q@w.e', 'nope')).toEqual({ ok: false, error: 'invalid_credentials' })
    expect((await b.signIn('Q@W.E', 'secret1')).ok).toBe(true)
  })

  it('profile: unique username ignoring case, nickname, bio, avatar', async () => {
    const store = memStore()
    const b = createMockBackend(store)
    await join(b, 'a@a.a', 'secret1', 'Steve')
    expect((await b.getProfile()).username).toBe('Steve')
    await b.signOut()
    await join(b, 'b@b.b', 'secret1', 'STEVE')
    expect((await b.getProfile()).username).toBeNull()
    expect(await b.usernameAvailable('steve')).toBe(false)
    expect(await b.usernameAvailable('Fresh')).toBe(true)
    expect(await b.setUsername('steve')).toEqual({ ok: false, error: 'username_taken' })
    expect(await b.setUsername('no way')).toEqual({ ok: false, error: 'invalid_username' })
    expect(await b.setUsername(' Fresh ')).toEqual({ ok: true, username: 'Fresh' })
    expect((await b.getUser())?.username).toBe('Fresh')
    expect(await b.usernameAvailable('fresh')).toBe(true)
    const p = await b.updateProfile({ display_name: 'Зоряний', bio: 'PvP' })
    expect(p).toMatchObject({ display_name: 'Зоряний', bio: 'PvP', avatar_url: null })
    const withAvatar = await b.uploadAvatar(new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }))
    expect(withAvatar.avatar_url).toMatch(/^data:image\/png;base64,/)
    expect((await b.removeAvatar()).avatar_url).toBeNull()
  })

  it('account: email change only to a free address, password change, demo bans', async () => {
    const b = createMockBackend(memStore(), () => new Date('2026-12-09T00:00:00Z'))
    await join(b, 'taken@x.y', 'secret1', 'One')
    await b.signOut()
    await join(b, 'me@x.y', 'secret1', 'Two')
    expect(await b.emailAvailable('TAKEN@x.y')).toBe(false)
    expect(await b.emailAvailable('me@x.y')).toBe(true)
    expect(await b.changeEmail('taken@x.y')).toEqual({ ok: false, error: 'email_taken' })
    expect(await b.changeEmail('nope')).toEqual({ ok: false, error: 'invalid_email' })
    expect(await b.changeEmail(' New@X.y ')).toEqual({ ok: true, needsConfirm: true })
    expect((await b.getUser())?.email).toBe('me@x.y')
    expect(await b.confirmEmailChange('new@x.y', '000000')).toEqual({ ok: false, error: 'invalid_code' })
    expect(await b.confirmEmailChange('new@x.y', DEMO_CODE)).toEqual({ ok: true })
    expect((await b.getUser())?.email).toBe('new@x.y')
    expect(await b.changePassword('123')).toEqual({ ok: false, error: 'weak_password' })
    expect(await b.changePassword('secret1')).toEqual({ ok: false, error: 'same_password' })
    expect(await b.changePassword('secret2')).toEqual({ ok: true })
    await b.signOut()
    expect((await b.signIn('new@x.y', 'secret2')).ok).toBe(true)
    expect(await b.myBan()).toBeNull()
    await b.signOut()
    await join(b, 'bad@banned.demo', 'secret1', 'Bad')
    expect(await b.myBan()).toEqual({ reason: 'Demo: temporary ban', banned_until: '2026-12-16T00:00:00.000Z' })
  })

  it('signup needs the email code; unconfirmed login is refused', async () => {
    const b = createMockBackend(memStore())
    expect(await b.signUp('c@c.c', 'secret1', 'Cee')).toEqual({ ok: true, user: null, needsConfirm: true })
    expect(await b.getUser()).toBeNull()
    expect(await b.signIn('c@c.c', 'secret1')).toEqual({ ok: false, error: 'email_not_confirmed' })
    expect((await b.verifySignupCode('c@c.c', '999999')).ok).toBe(false)
    expect((await b.verifySignupCode('c@c.c', DEMO_CODE)).ok).toBe(true)
    expect((await b.getUser())?.email).toBe('c@c.c')
  })

  it('2FA: one method at a time, each new login must pass it', async () => {
    const b = createMockBackend(memStore())
    await join(b, 't@t.t', 'secret1', 'Tee')
    expect(await b.twoFactorState()).toEqual({ totp: false, email: false, satisfied: true })
    const e = await b.enrollTotp()
    expect(e.qr).toMatch(/^data:image\/svg\+xml/)
    expect(await b.confirmTotp(e.factorId, '000000')).toEqual({ ok: false, error: 'invalid_code' })
    expect(await b.confirmTotp(e.factorId, DEMO_CODE)).toEqual({ ok: true })
    expect(await b.verifyEmailCode(DEMO_CODE, true)).toEqual({ ok: false, error: 'totp_enabled' })
    await b.signOut()
    expect((await b.signIn('t@t.t', 'secret1')).ok).toBe(true)
    expect(await b.twoFactorState()).toEqual({ totp: true, email: false, satisfied: false })
    expect(await b.disableTotp()).toEqual({ ok: false, error: 'second_factor_required' })
    expect(await b.verifyTotp(DEMO_CODE)).toEqual({ ok: true })
    expect((await b.twoFactorState()).satisfied).toBe(true)
    expect(await b.disableTotp()).toEqual({ ok: true })
    expect(await b.sendEmailCode()).toEqual({ ok: true })
    expect(await b.verifyEmailCode(DEMO_CODE, true)).toEqual({ ok: true })
    await b.signOut()
    await b.signIn('t@t.t', 'secret1')
    expect(await b.twoFactorState()).toEqual({ totp: false, email: true, satisfied: false })
    expect(await b.verifyEmailCode(DEMO_CODE, false)).toEqual({ ok: true })
    expect((await b.twoFactorState()).satisfied).toBe(true)
  })
})
