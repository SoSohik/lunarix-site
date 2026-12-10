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

/** Same limit the launcher enforces for global chat. */
export const CHAT_MAX = 300
/** Launcher rows: free-text ids such as CHAT_<ms>_<rand>, author nickname and the text. */
export function launcherChatMessages(value: unknown): ChatMessage[] {
  if (!Array.isArray(value)) throw new Error('generic')
  const rows: ChatMessage[] = []
  for (const m of value) {
    if (!m || typeof m !== 'object') continue
    const r = m as Record<string, unknown>
    const content = r.content && typeof r.content === 'object' ? r.content as Record<string, unknown> : {}
    const body = typeof content.message === 'string' ? content.message : typeof r.description === 'string' ? r.description : ''
    const author = typeof r.author === 'string' ? r.author : typeof content.author === 'string' ? content.author : ''
    if (typeof r.id !== 'string' || r.id.length > 96 || !author || author.length > 64 || !body.trim() || body.length > 2000
      || typeof r.created_at !== 'string' || !Number.isFinite(Date.parse(r.created_at))) continue
    rows.push({ id: r.id, author, body: body.trim(), created_at: r.created_at })
  }
  return [...new Map(rows.map(r => [r.id, r])).values()].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : 1))
}
/** The launcher's global chat (cloud_configs name=global_chat): site and launcher see one conversation. */
export function createLauncherChat(db: SupabaseClient, me: () => Promise<string>): ChatBackend {
  const ids = new Map<string, string>()
  let last = 0
  return {
    async chatHistory() {
      const { data, error } = await db.from('cloud_configs').select('id,author,description,content,created_at')
        .eq('name', 'global_chat').order('created_at', { ascending: false }).limit(100)
      if (error) throw new Error('generic')
      return launcherChatMessages(data)
    },
    async chatSend(body, nonce) {
      const text = body.trim()
      if (!validChatText(text) || [...text].length > CHAT_MAX) throw new Error('invalid_message')
      const author = (await me()).trim()
      if (!author) throw new Error('profile_required')
      if (!ids.has(nonce) && Date.now() - last < 3000) throw new Error('rate_limited')
      // One row id per attempt: a retry after a lost response hits the same id instead of a duplicate.
      const id = ids.get(nonce) ?? `CHAT_${Date.now()}_${Math.floor(100 + Math.random() * 900)}`
      ids.set(nonce, id)
      last = Date.now()
      const created = Date.now() / 1000
      const { error } = await db.from('cloud_configs').insert({
        id, name: 'global_chat', author, description: text, downloads: 0,
        content: { message: text, author, created_at: created },
      })
      if (error && error.code !== '23505') throw new Error('generic')
      return { id, author, body: text, created_at: new Date(created * 1000).toISOString() }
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
