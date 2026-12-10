import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { chatCopy } from '../i18n/chat'
import { backend } from '../lib/api'
import { CHAT_MAX, chatError, validChatText, type ChatError, type ChatMessage } from '../lib/api/chat'
import './chat.css'

export function Chat() {
  const { user, ready } = useAuth()
  const { lang } = useI18n()
  const c = chatCopy[lang]
  return <section className="chat-page"><h1 className="h2">{c.title}</h1><p className="lead">{c.intro}</p>
    {!ready ? <p>{c.loading}</p> : !user ? <Link className="btn" to="/auth">{c.login}</Link> : <ChatRoom key={user.id} />}
  </section>
}
const canSend = (s: string) => validChatText(s) && [...s.trim()].length <= CHAT_MAX
function ChatRoom() {
  const { lang } = useI18n(), c = chatCopy[lang]
  const [rows, setRows] = useState<ChatMessage[]>([])
  const [error, setError] = useState<ChatError | null>(null)
  const [draft, setDraft] = useState(''), [busy, setBusy] = useState(false), [loaded, setLoaded] = useState(false)
  const [uncertain, setUncertain] = useState(false)
  const alive = useRef(false), reading = useRef(false), sending = useRef(false)
  const attempt = useRef<{ body: string; nonce: string } | null>(null)
  const refresh = async () => {
    if (reading.current) return
    reading.current = true
    try { const next = await backend.chatHistory(); if (alive.current) { setRows(next); setError(null) } }
    catch (e) { if (alive.current) { setRows([]); setError(chatError(e)) } }
    finally { reading.current = false; if (alive.current) setLoaded(true) }
  }
  useEffect(() => {
    alive.current = true
    queueMicrotask(() => { if (alive.current) void refresh() })
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && !sending.current) void refresh() }, 8000)
    const reconnect = () => { if (!sending.current) void refresh() }
    window.addEventListener('online', reconnect)
    return () => { alive.current = false; clearInterval(timer); window.removeEventListener('online', reconnect) }
  }, [])
  const send = async (event: FormEvent) => {
    event.preventDefault()
    if (sending.current || !canSend(draft)) return
    sending.current = true; setBusy(true); setError(null)
    const body = draft.trim()
    if (attempt.current?.body !== body) attempt.current = { body, nonce: crypto.randomUUID() }
    try {
      await backend.chatSend(body, attempt.current.nonce)
      if (alive.current) { setDraft(''); setUncertain(false); attempt.current = null; await refresh() }
    } catch (e) { if (alive.current) { setError(chatError(e)); setUncertain(true) } }
    finally { sending.current = false; if (alive.current) setBusy(false) }
  }
  return <div className="chat-room">
    {backend.mock && <p className="chip chip--pink">{c.demo}</p>}
    <div className="chat-toolbar"><p className="muted small">{c.hint}</p><button className="btn btn--ghost btn--small" onClick={() => void refresh()} disabled={busy}>{c.refresh}</button></div>
    {error && <p className={error === 'backend_pending' ? 'msg msg--pending' : 'msg msg--err'} role={error === 'backend_pending' ? 'status' : 'alert'}>{c[error]}</p>}
    <ol className="chat-history" aria-label={c.title} aria-busy={!loaded}>
      {rows.map(row => <li key={row.id}><div className="chat-meta"><strong>{row.author}</strong><time dateTime={row.created_at}>{new Date(row.created_at).toLocaleString(lang === 'ua' ? 'uk-UA' : lang)}</time></div><p>{row.body}</p></li>)}
    </ol>
    {loaded && !error && !rows.length && <p className="muted">{c.empty}</p>}
    <form onSubmit={send} className="chat-compose">
      <label htmlFor="chat-message">{c.label}</label>
      <textarea id="chat-message" value={draft} onChange={e => setDraft(e.target.value)} maxLength={CHAT_MAX * 2} rows={3} disabled={busy || error === 'backend_pending'} aria-describedby="chat-count" />
      <div className="chat-toolbar"><span id="chat-count" className="muted small">{[...draft.trim()].length}/{CHAT_MAX}</span><button className="btn" disabled={busy || error === 'backend_pending' || !canSend(draft)}>{busy ? c.loading : c.send}</button></div>
      {uncertain && <p role="status" className="muted small">{c.retry}</p>}
    </form>
  </div>
}
