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

/** One JWT-authenticated RPC. No fallback to the launcher's anonymous legacy API. */
export function createSupabaseSocial(sb: SupabaseClient): SocialBackend {
  const call = async (action: string, target: string | null = null, id: string | null = null) => {
    const { data, error } = await sb.rpc('site_social', { p_action: action, p_target: target, p_id: id })
    if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'backend_pending' : 'generic')
    if (!data || typeof data !== 'object') throw new Error('generic')
    if (data.error) throw new Error(SOCIAL_ERRORS.includes(data.error) ? data.error : 'generic')
    return data
  }
  return {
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
}

export function relationship(rows: SocialRequest[], me: string, username: string) {
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const row = rows.find((r) => (same(r.sender, me) && same(r.receiver, username)) || (same(r.receiver, me) && same(r.sender, username)))
  if (!row) return { kind: 'none' as const, row: null }
  return { kind: row.status === 'accepted' ? 'friend' as const : same(row.receiver, me) ? 'incoming' as const : 'outgoing' as const, row }
}
