import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { fakeRest } from './fakeRest.test-util'
import { createLauncherSocial, createSupabaseSocial, relationship } from './social'
import { createLauncherChat, launcherChatMessages } from './chat'
import { createLauncherCosmetics, gameLoadout, loadoutRowId } from './cosmetics'
import { CLIENT_COSMETICS } from '../../data/clientCosmetics'

const avatar = (p: string) => `https://cdn.invalid/${p}`
const as = (name: string) => async () => name

describe('friends on the launcher table (friend_requests)', () => {
  it('shows the same rows the launcher wrote, both directions, and works both ways', async () => {
    const rest = fakeRest({
      friend_requests: [
        { id: 1, sender: 'Orbit', receiver: 'Comet', status: 'accepted' },
        { id: 2, sender: 'Nova', receiver: 'Orbit', status: 'pending' },
        { id: 3, sender: 'Orbit', receiver: 'Luna', status: 'pending' },
        { id: 4, sender: 'Nova', receiver: 'Comet', status: 'accepted' }, // not mine
      ],
      profiles: [{ username: 'Comet', display_name: 'Comet player', bio: 'hi', avatar_path: 'c/avatar.png' }, { username: 'Orbit', display_name: null, bio: '', avatar_path: null }],
    })
    const orbit = createLauncherSocial(rest.db, as('Orbit'), avatar)
    const view = await orbit.socialOverview()
    expect(view).toMatchObject({ linked: true, me: 'Orbit', truncated: false })
    expect(view.requests.map((r) => r.id)).toEqual(['1', '2', '3'])
    expect(relationship(view.requests, 'Orbit', 'Comet').kind).toBe('friend')
    expect(relationship(view.requests, 'Orbit', 'Nova').kind).toBe('incoming')
    expect(relationship(view.requests, 'Orbit', 'Luna').kind).toBe('outgoing')
    await orbit.acceptFriendRequest('2')
    expect(rest.tables.friend_requests.find((r) => r.id === 2)?.status).toBe('accepted')
    await expect(orbit.acceptFriendRequest('3')).rejects.toThrow('stale_request') // only the receiver accepts
    await orbit.deleteFriendRequest('3')
    await expect(orbit.deleteFriendRequest('4')).rejects.toThrow('stale_request') // a stranger's row
    expect(await orbit.searchPlayers('co')).toEqual([{ username: 'Comet', display_name: 'Comet player', bio: 'hi', avatar_url: 'https://cdn.invalid/c/avatar.png' }])
    expect(await orbit.searchPlayers('Orb')).toEqual([])
  })
  it('sends exactly the row shape the launcher inserts, refuses duplicates and self', async () => {
    const rest = fakeRest({ friend_requests: [{ id: 9, sender: 'Comet', receiver: 'Orbit', status: 'pending' }] })
    const orbit = createLauncherSocial(rest.db, as('Orbit'), avatar)
    await expect(orbit.sendFriendRequest('Comet')).rejects.toThrow('already_exists')
    await expect(orbit.sendFriendRequest('Orbit')).rejects.toThrow('self_request')
    await expect(orbit.sendFriendRequest('bad name),x')).rejects.toThrow('not_found')
    await orbit.sendFriendRequest('Luna')
    expect(rest.tables.friend_requests.at(-1)).toMatchObject({ sender: 'Orbit', receiver: 'Luna', status: 'pending' })
    const luna = createLauncherSocial(rest.db, as('Luna'), avatar)
    const incoming = (await luna.socialOverview()).requests
    expect(relationship(incoming, 'Luna', 'Orbit').kind).toBe('incoming')
  })
  it('without a username asks to pick one instead of showing an empty list; errors stay generic', async () => {
    const rest = fakeRest({ friend_requests: [] })
    expect(await createLauncherSocial(rest.db, as(''), avatar).socialOverview()).toEqual({ linked: false, me: null, requests: [], truncated: false })
    const orbit = createLauncherSocial(rest.db, as('Orbit'), avatar)
    rest.failNext('42501')
    await expect(orbit.socialOverview()).rejects.toThrow('generic')
  })
  it('uses site_social when deployed and falls back to the launcher table only when it is missing', async () => {
    const rest = fakeRest({ friend_requests: [{ id: 1, sender: 'Orbit', receiver: 'Comet', status: 'accepted' }] })
    const rpc = vi.fn().mockResolvedValue({ data: { linked: true, me: 'Orbit', requests: [], truncated: false }, error: null })
    const deployed = createSupabaseSocial({ rpc } as unknown as SupabaseClient, createLauncherSocial(rest.db, as('Orbit'), avatar))
    expect((await deployed.socialOverview()).requests).toEqual([])
    expect(rest.log).toEqual([])
    rpc.mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
    const missing = createSupabaseSocial({ rpc } as unknown as SupabaseClient, createLauncherSocial(rest.db, as('Orbit'), avatar))
    expect((await missing.socialOverview()).requests).toHaveLength(1)
    await missing.socialOverview()
    expect(rpc).toHaveBeenCalledTimes(2) // remembered: no second RPC probe
    rpc.mockResolvedValue({ data: { error: 'second_factor_required' }, error: null })
    const locked = createSupabaseSocial({ rpc } as unknown as SupabaseClient, createLauncherSocial(rest.db, as('Orbit'), avatar))
    await expect(locked.socialOverview()).rejects.toThrow('second_factor_required')
  })
})

describe('global chat shared with the launcher (cloud_configs global_chat)', () => {
  it('reads launcher messages in order and posts in the launcher row shape, retry-safe', async () => {
    const rest = fakeRest({ cloud_configs: [
      { id: 'CHAT_2', name: 'global_chat', author: 'Comet', description: 'second', content: { message: 'second' }, created_at: '2026-12-10T10:00:02Z' },
      { id: 'CHAT_1', name: 'global_chat', author: 'Nova', description: 'first', content: { message: 'first' }, created_at: '2026-12-10T10:00:01Z' },
      { id: 'STATUS_NOVA', name: 'player_status', author: 'Nova', content: {}, created_at: '2026-12-10T10:00:03Z' },
    ] })
    const chat = createLauncherChat(rest.db, as('Orbit'))
    expect((await chat.chatHistory()).map((m) => m.body)).toEqual(['first', 'second'])
    const sent = await chat.chatSend('  hello  ', 'n1')
    const again = await chat.chatSend('hello', 'n1') // lost response, same attempt
    expect(again.id).toBe(sent.id)
    const rows = rest.tables.cloud_configs.filter((r) => r.name === 'global_chat' && r.author === 'Orbit')
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ description: 'hello', downloads: 0, content: { message: 'hello', author: 'Orbit' } })
    await expect(chat.chatSend('x'.repeat(301), 'n2')).rejects.toThrow('invalid_message')
    await expect(chat.chatSend('next', 'n3')).rejects.toThrow('rate_limited')
    await expect(createLauncherChat(rest.db, as('')).chatSend('hi', 'n4')).rejects.toThrow('profile_required')
  })
  it('skips malformed rows instead of failing the whole history', () => {
    expect(launcherChatMessages([null, { id: 'A' }, { id: 'B', author: 'X', description: 'ok', created_at: '2026-12-10T10:00:00Z' }])).toHaveLength(1)
  })
})

describe('cosmetics loadout shared with the launcher (cloud_configs cosmetic_loadout)', () => {
  const cape = CLIENT_COSMETICS.find((c) => c.type === 'CAPE')!
  const hat = CLIENT_COSMETICS.find((c) => c.type === 'HAT')!
  it('starts from what the game last broadcast, saves cosmetics.json shape, detects other-device edits', async () => {
    const rest = fakeRest({ cloud_configs: [{ id: 'STATUS_ORBIT', name: 'player_status', author: 'Orbit', content: { cosmetics: { HAT: hat.index, PET: 250 } } }] })
    const api = createLauncherCosmetics(rest.db, as('Orbit'))
    const first = await api.cosmeticsOverview('uid')
    expect(first.revision).toBe(0)
    expect(first.equipped.map((e) => e.type).sort()).toEqual(['HAT', 'PET'])
    const next = await api.equipCosmetic('uid', 'CAPE', `client-${cape.index}`, 0)
    const row = rest.tables.cloud_configs.find((r) => r.id === loadoutRowId('Orbit'))!
    expect(row).toMatchObject({ name: 'cosmetic_loadout', author: 'Orbit', content: { CAPE: cape.index, HAT: hat.index, PET: 250 } })
    await expect(api.equipCosmetic('uid', 'HAT', null, 0)).rejects.toThrow('stale_revision')
    const off = await api.equipCosmetic('uid', 'HAT', null, next.revision)
    expect(off.equipped.some((e) => e.type === 'HAT')).toBe(false)
    const saved = rest.tables.cloud_configs.find((r) => r.id === loadoutRowId('Orbit'))!
    expect((saved.content as Record<string, unknown>).HAT).toBeUndefined()
    await expect(api.equipCosmetic('uid', 'HAT', `client-${cape.index}`, off.revision)).rejects.toThrow('invalid_selection')
  })
  it('accepts only integer slots and ignores junk in cosmetics.json data', () => {
    expect(gameLoadout({ CAPE: cape.index, HAT: 'x', WINGS: -1, BACKPACK: cape.index, junk: 1 })).toEqual({ CAPE: cape.index })
  })
})
