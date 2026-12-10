import type { SupabaseClient } from '@supabase/supabase-js'

/** Only public profile fields, never accounts rows, email, IDs or presence. */
export interface SocialPlayer {
  username: string
  display_name: string | null
  bio: string
  avatar_url: string | null
}
export interface SocialRequest {
  id: string
  sender: string
  receiver: string
  status: 'pending' | 'accepted'
}
export interface SocialOverview {
  linked: boolean
  me: string | null
  requests: SocialRequest[]
  truncated: boolean
}
export interface SocialBackend {
  socialOverview(): Promise<SocialOverview>
  searchPlayers(query: string): Promise<SocialPlayer[]>
  sendFriendRequest(username: string): Promise<void>
  acceptFriendRequest(id: string): Promise<void>
  deleteFriendRequest(id: string): Promise<void>
}
export const SOCIAL_ERRORS = ['backend_pending', 'account_unlinked', 'second_factor_required', 'not_authenticated', 'not_found', 'self_request', 'already_exists', 'stale_request', 'invalid_query', 'generic'] as const
export type SocialErrorCode = typeof SOCIAL_ERRORS[number]
export function socialError(error: unknown): SocialErrorCode {
  const message = error instanceof Error ? error.message : ''
  return SOCIAL_ERRORS.includes(message as SocialErrorCode) ? message as SocialErrorCode : 'generic'
}

/** Most rows one overview reads from the launcher's table. */
export const LEGACY_LIMIT = 500
/** Names the launcher stores in friend_requests: profile handles (3-16 of A-Z a-z 0-9 _) and older nicknames. */
export const validName = (s: string) => /^[A-Za-z0-9_]{2,32}$/.test(s)
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()

/**
 * The same `public.friend_requests` rows the released launcher (2.2.x) reads and writes,
 * through the public anon client like the launcher, so both apps always show the same list.
 * `me` is the signed-in account's own profile handle (server-side profiles.username).
 */
export function createLauncherSocial(db: SupabaseClient, me: () => Promise<string>, avatarUrl: (path: string) => string): SocialBackend {
  const actor = async () => {
    const name = (await me()).trim()
    if (!validName(name)) throw new Error('account_unlinked')
    return name
  }
  const fail = (error: unknown): never => { void error; throw new Error('generic') }
  const status = (v: unknown): v is SocialRequest['status'] => v === 'pending' || v === 'accepted'
  return {
    async socialOverview() {
      let name: string
      try { name = await actor() } catch (e) {
        if (socialError(e) === 'account_unlinked') return { linked: false, me: null, requests: [], truncated: false }
        throw e
      }
      const { data, error } = await db.from('friend_requests').select('id,sender,receiver,status')
        .or(`sender.eq.${name},receiver.eq.${name}`).order('id', { ascending: true }).limit(LEGACY_LIMIT)
      if (error || !Array.isArray(data)) fail(error)
      const requests: SocialRequest[] = []
      for (const r of data as Record<string, unknown>[]) {
        const id = typeof r.id === 'number' || typeof r.id === 'string' ? String(r.id) : ''
        if (!id || typeof r.sender !== 'string' || typeof r.receiver !== 'string' || !status(r.status)) continue
        if (!same(r.sender, name) && !same(r.receiver, name)) continue
        // Old launcher builds could insert the same pair twice; show each person once.
        const other = (same(r.sender, name) ? r.receiver : r.sender).toLowerCase()
        const prior = requests.findIndex((x) => (same(x.sender, name) ? x.receiver : x.sender).toLowerCase() === other)
        if (prior >= 0) { if (r.status === 'accepted') requests[prior] = { id, sender: r.sender, receiver: r.receiver, status: r.status }; continue }
        requests.push({ id, sender: r.sender, receiver: r.receiver, status: r.status })
      }
      return { linked: true, me: name, requests, truncated: data!.length >= LEGACY_LIMIT }
    },
    async searchPlayers(query) {
      const name = await actor()
      const q = query.trim()
      if (q.length < 2 || q.length > 64) throw new Error('invalid_query')
      if (!/^[A-Za-z0-9_]+$/.test(q)) return []
      const { data, error } = await db.from('profiles').select('username,display_name,bio,avatar_path')
        .ilike('username', `${q.replaceAll('_', '\\_')}%`).order('username').limit(21)
      if (error || !Array.isArray(data)) fail(error)
      return (data as { username: unknown; display_name: unknown; bio: unknown; avatar_path: unknown }[])
        .filter((p) => typeof p.username === 'string' && validName(p.username) && !same(p.username, name))
        .slice(0, 20)
        .map((p) => ({
          username: p.username as string,
          display_name: typeof p.display_name === 'string' ? p.display_name : null,
          bio: typeof p.bio === 'string' ? p.bio : '',
          avatar_url: typeof p.avatar_path === 'string' && p.avatar_path ? avatarUrl(p.avatar_path) : null,
        }))
    },
    async sendFriendRequest(username) {
      const name = await actor()
      const target = username.trim()
      if (!validName(target)) throw new Error('not_found')
      if (same(target, name)) throw new Error('self_request')
      const { data, error } = await db.from('friend_requests').select('id')
        .or(`and(sender.eq.${name},receiver.eq.${target}),and(sender.eq.${target},receiver.eq.${name})`).limit(1)
      if (error) fail(error)
      if (data?.length) throw new Error('already_exists')
      const { error: insert } = await db.from('friend_requests').insert({ sender: name, receiver: target, status: 'pending' })
      if (insert) fail(insert)
    },
    async acceptFriendRequest(id) {
      const name = await actor()
      if (!/^[\w-]{1,64}$/.test(id)) throw new Error('stale_request')
      const { data, error } = await db.from('friend_requests').update({ status: 'accepted' })
        .eq('id', id).eq('receiver', name).eq('status', 'pending').select('id')
      if (error) fail(error)
      if (!data?.length) throw new Error('stale_request')
    },
    async deleteFriendRequest(id) {
      const name = await actor()
      if (!/^[\w-]{1,64}$/.test(id)) throw new Error('stale_request')
      const { data, error } = await db.from('friend_requests').delete()
        .eq('id', id).or(`sender.eq.${name},receiver.eq.${name}`).select('id')
      if (error) fail(error)
      if (!data?.length) throw new Error('stale_request')
    },
  }
}

/**
 * Prefers the JWT-authenticated `site_social` RPC (shared with the launcher's authenticated
 * build) whenever it is deployed; until then reads the launcher's live friend_requests table.
 */
export function createSupabaseSocial(sb: SupabaseClient, fallback?: SocialBackend): SocialBackend {
  let pending = false
  const call = async (action: string, target: string | null = null, id: string | null = null) => {
    const { data, error } = await sb.rpc('site_social', { p_action: action, p_target: target, p_id: id })
    if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'backend_pending' : 'generic')
    if (!data || typeof data !== 'object') throw new Error('generic')
    if (data.error) throw new Error(SOCIAL_ERRORS.includes(data.error) ? data.error : 'generic')
    return data
  }
  const rpc: SocialBackend = {
    socialOverview: () => call('overview'),
    async searchPlayers(query) {
      const data = await call('search', query.trim())
      return (data.players as (Omit<SocialPlayer, 'avatar_url'> & { avatar_path: string | null })[]).map((p) => ({
        username: p.username, display_name: p.display_name, bio: p.bio,
        avatar_url: p.avatar_path ? sb.storage.from('avatars').getPublicUrl(p.avatar_path).data.publicUrl : null,
      }))
    },
    async sendFriendRequest(username) { await call('send', username) },
    async acceptFriendRequest(id) { await call('accept', null, id) },
    async deleteFriendRequest(id) { await call('delete', null, id) },
  }
  if (!fallback) return rpc
  const pick = <K extends keyof SocialBackend>(key: K) => (async (...args: Parameters<SocialBackend[K]>) => {
    const run = (b: SocialBackend) => (b[key] as (...a: Parameters<SocialBackend[K]>) => ReturnType<SocialBackend[K]>)(...args)
    if (pending) return run(fallback)
    try { return await run(rpc) } catch (e) {
      if (socialError(e) !== 'backend_pending') throw e
      pending = true
      return run(fallback)
    }
  }) as SocialBackend[K]
  return {
    socialOverview: pick('socialOverview'), searchPlayers: pick('searchPlayers'), sendFriendRequest: pick('sendFriendRequest'),
    acceptFriendRequest: pick('acceptFriendRequest'), deleteFriendRequest: pick('deleteFriendRequest'),
  }
}

export function relationship(rows: SocialRequest[], me: string, username: string) {
  const row = rows.find((r) => (same(r.sender, me) && same(r.receiver, username)) || (same(r.receiver, me) && same(r.sender, username)))
  if (!row) return { kind: 'none' as const, row: null }
  return { kind: row.status === 'accepted' ? 'friend' as const : same(row.receiver, me) ? 'incoming' as const : 'outgoing' as const, row }
}
