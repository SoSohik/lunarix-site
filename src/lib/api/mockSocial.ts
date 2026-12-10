import type { SocialBackend, SocialOverview, SocialPlayer, SocialRequest } from './social'
import { relationship } from './social'

export interface MockSocialState { requests: SocialRequest[]; sequence: number }
/** Preview-only store. Never used by the Supabase backend. */
export function createMockSocial(options: {
  authorize: () => string
  players: () => SocialPlayer[]
  read: () => MockSocialState
  write: (state: MockSocialState) => void
}): SocialBackend {
  const { authorize, players, read, write } = options
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  return {
    async socialOverview(): Promise<SocialOverview> {
      const me = authorize()
      return { linked: !!me, me: me || null, requests: read().requests.filter((r) => same(r.sender, me) || same(r.receiver, me)), truncated: false }
    },
    async searchPlayers(query) {
      const me = authorize()
      if (!me) throw new Error('account_unlinked')
      const q = query.trim().toLowerCase()
      if (q.length < 2 || q.length > 64) throw new Error('invalid_query')
      return players().filter((p) => !same(p.username, me) && p.username.toLowerCase().startsWith(q)).slice(0, 20)
    },
    async sendFriendRequest(username) {
      const me = authorize()
      if (!me) throw new Error('account_unlinked')
      if (same(me, username)) throw new Error('self_request')
      const target = players().find((p) => same(p.username, username))
      if (!target) throw new Error('not_found')
      const state = read()
      if (relationship(state.requests, me, target.username).row) throw new Error('already_exists')
      state.requests.push({ id: String(++state.sequence), sender: me, receiver: target.username, status: 'pending' })
      write(state)
    },
    async acceptFriendRequest(id) {
      const me = authorize(), state = read()
      const row = state.requests.find((r) => r.id === id && same(r.receiver, me) && r.status === 'pending')
      if (!row) throw new Error('stale_request')
      row.status = 'accepted'; write(state)
    },
    async deleteFriendRequest(id) {
      const me = authorize(), state = read()
      const row = state.requests.find((r) => r.id === id && (same(r.sender, me) || same(r.receiver, me)))
      if (!row) throw new Error('stale_request')
      state.requests = state.requests.filter((r) => r.id !== id); write(state)
    },
  }
}
