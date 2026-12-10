import type { SupabaseClient } from '@supabase/supabase-js'

/** Public message only: no auth UID, email or client nonce leaves the RPC. */
export interface ChatMessage { id: string; author: string; body: string; created_at: string }
export interface ChatBackend {
  chatHistory(): Promise<ChatMessage[]>
  chatSend(body: string, nonce: string): Promise<ChatMessage>
}
export const CHAT_ERRORS = ['backend_pending', 'not_authenticated', 'second_factor_required', 'profile_required', 'invalid_message', 'rate_limited', 'nonce_conflict', 'generic'] as const
export type ChatError = typeof CHAT_ERRORS[number]
export function chatError(e: unknown): ChatError {
  return e instanceof Error && CHAT_ERRORS.includes(e.message as ChatError) ? e.message as ChatError : 'generic'
}
// eslint-disable-next-line no-control-regex -- reject unsafe C0/DEL message controls
export const validChatText = (s: string) => [...s.trim()].length >= 1 && [...s.trim()].length <= 500 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(s)
export function chatMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value) || value.length > 100) throw new Error('generic')
  const rows = value.map((m: unknown) => {
    if (!m || typeof m !== 'object') throw new Error('generic')
    const r = m as Record<string, unknown>
    if (typeof r.id !== 'string' || !/^\d{1,20}$/.test(r.id) || typeof r.author !== 'string' || r.author.length > 64 || typeof r.body !== 'string' || !validChatText(r.body) || typeof r.created_at !== 'string' || !Number.isFinite(Date.parse(r.created_at))) throw new Error('generic')
    return { id: r.id, author: r.author, body: r.body, created_at: r.created_at }
  })
  return [...new Map(rows.map(r => [r.id, r])).values()].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1)
}
export function createSupabaseChat(sb: SupabaseClient): ChatBackend {
  const call = async (action: 'history' | 'send', body: string | null = null, nonce: string | null = null) => {
    const { data, error } = await sb.rpc('site_chat', { p_action: action, p_body: body, p_nonce: nonce })
    if (error) throw new Error(['PGRST202', '42883'].includes(error.code) ? 'backend_pending' : 'generic')
    if (!data || typeof data !== 'object') throw new Error('generic')
    if (data.error) throw new Error(CHAT_ERRORS.includes(data.error) ? data.error : 'generic')
    return data
  }
  return {
    async chatHistory() { return chatMessages((await call('history')).messages) },
    async chatSend(body, nonce) {
      if (!validChatText(body)) throw new Error('invalid_message')
      const r = await call('send', body.trim(), nonce)
      return chatMessages([r.message])[0]
    },
  }
}

/** Ephemeral browser-only demo; no legacy or production messages. */
export function createMockChat(getUser: () => { id: string; username: string } | null): ChatBackend {
  const rows: ChatMessage[] = []
  const nonces = new Map<string, ChatMessage>()
  const times = new Map<string, number>()
  const me = () => { const u = getUser(); if (!u) throw new Error('not_authenticated'); return u }
  return {
    async chatHistory() { me(); return rows.slice(-100) },
    async chatSend(body, nonce) {
      const u = me(); body = body.trim()
      if (!validChatText(body)) throw new Error('invalid_message')
      const key = u.id + ':' + nonce, prior = nonces.get(key)
      if (prior) { if (prior.body !== body) throw new Error('nonce_conflict'); return prior }
      if (Date.now() - (times.get(u.id) ?? 0) < 3000) throw new Error('rate_limited')
      const row = { id: String(rows.length + 1), author: u.username, body, created_at: new Date().toISOString() }
      times.set(u.id, Date.now()); rows.push(row); nonces.set(key, row)
      return row
    },
  }
}
