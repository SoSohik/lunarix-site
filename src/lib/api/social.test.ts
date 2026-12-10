import { describe, expect, it, vi } from 'vitest'
import { createMockBackend, type Store } from './mock'
import { createSupabaseSocial, relationship, socialError } from './social'
import type { SupabaseClient } from '@supabase/supabase-js'

const store = (): Store => {
  let value: string | null = null
  return { get: () => value, set: (v) => { value = v } }
}
const signUp = async (b: ReturnType<typeof createMockBackend>, name: string) => {
  await b.signUp(`${name}@example.invalid`, 'fixture-password', name)
  await b.verifySignupCode(`${name}@example.invalid`, '123456')
}
describe('social: same account, private request state', () => {
  it('searches public profiles, sends, accepts and removes across two clients', async () => {
    const shared = store(), a = createMockBackend(shared), b = createMockBackend(shared)
    await signUp(a, 'Orbit')
    await signUp(b, 'Comet')
    await b.updateProfile({ display_name: 'Comet player', bio: 'Public bio' })
    await a.signIn('Orbit@example.invalid', 'fixture-password')
    expect(await a.searchPlayers('co')).toEqual([{ username: 'Comet', display_name: 'Comet player', bio: 'Public bio', avatar_url: null }])
    await a.sendFriendRequest('comet')
    const outgoing = await a.socialOverview()
    expect(outgoing.requests).toHaveLength(1)
    await expect(a.sendFriendRequest('COMET')).rejects.toThrow('already_exists')
    await expect(a.acceptFriendRequest(outgoing.requests[0].id)).rejects.toThrow('stale_request')
    await b.signIn('Comet@example.invalid', 'fixture-password')
    expect(relationship((await b.socialOverview()).requests, 'Comet', 'Orbit').kind).toBe('incoming')
    await b.acceptFriendRequest(outgoing.requests[0].id)
    expect(relationship((await a.socialOverview()).requests, 'Comet', 'Orbit').kind).toBe('friend')
    await b.deleteFriendRequest(outgoing.requests[0].id)
    expect((await a.socialOverview()).requests).toEqual([])
  })
  it('handles decline, cancel, unknown, self, stale and third-party access', async () => {
    const b = createMockBackend(store())
    await expect(b.socialOverview()).rejects.toThrow('not_authenticated')
    await signUp(b, 'Orbit')
    await signUp(b, 'Comet')
    await signUp(b, 'Stranger')
    await b.signIn('Orbit@example.invalid', 'fixture-password')
    await expect(b.sendFriendRequest('Orbit')).rejects.toThrow('self_request')
    await expect(b.sendFriendRequest('Missing')).rejects.toThrow('not_found')
    await expect(b.searchPlayers('O')).rejects.toThrow('invalid_query')
    await b.sendFriendRequest('Comet')
    const id = (await b.socialOverview()).requests[0].id
    await b.signIn('Stranger@example.invalid', 'fixture-password')
    expect((await b.socialOverview()).requests).toEqual([])
    await expect(b.deleteFriendRequest(id)).rejects.toThrow('stale_request')
    await expect(b.acceptFriendRequest(id)).rejects.toThrow('stale_request')
    await b.signIn('Comet@example.invalid', 'fixture-password')
    await b.deleteFriendRequest(id) // decline
    await expect(b.acceptFriendRequest(id)).rejects.toThrow('stale_request')
    await b.signIn('Orbit@example.invalid', 'fixture-password')
    await b.sendFriendRequest('Comet')
    await b.deleteFriendRequest((await b.socialOverview()).requests[0].id) // cancel
    expect((await b.socialOverview()).requests).toEqual([])
  })
  it('requires second factor server-side and does not fall back to anonymous legacy APIs', async () => {
    const b = createMockBackend(store())
    await signUp(b, 'Orbit')
    await b.confirmTotp('demo-factor', '123456')
    await b.signOut()
    await b.signIn('Orbit@example.invalid', 'fixture-password')
    await expect(b.socialOverview()).rejects.toThrow('second_factor_required')
    await b.verifyTotp('123456')
    expect((await b.socialOverview()).linked).toBe(true)
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
    const api = createSupabaseSocial({ rpc } as unknown as SupabaseClient)
    await expect(api.socialOverview()).rejects.toThrow('backend_pending')
    expect(rpc).toHaveBeenCalledExactlyOnceWith('site_social', { p_action: 'overview', p_target: null, p_id: null })
  })
  it('uses typed RPC operations, handles stale/network errors without leaking server details', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { ok: true }, error: null })
    const api = createSupabaseSocial({ rpc } as unknown as SupabaseClient)
    await api.sendFriendRequest('Comet')
    await api.acceptFriendRequest('42')
    await api.deleteFriendRequest('42')
    expect(rpc.mock.calls.map((c) => c[1])).toEqual([
      { p_action: 'send', p_target: 'Comet', p_id: null },
      { p_action: 'accept', p_target: null, p_id: '42' },
      { p_action: 'delete', p_target: null, p_id: '42' },
    ])
    rpc.mockResolvedValue({ data: { error: 'stale_request' }, error: null })
    await expect(api.acceptFriendRequest('42')).rejects.toThrow('stale_request')
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'private SQL detail' } })
    await expect(api.socialOverview()).rejects.toThrow('generic')
    expect(socialError(new Error('private SQL detail'))).toBe('generic')
  })
})
