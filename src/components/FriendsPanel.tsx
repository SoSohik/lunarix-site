import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import { relationship, socialError, type SocialErrorCode, type SocialOverview, type SocialPlayer } from '../lib/api/social'
import { Avatar } from './Avatar'

type Tab = 'friends' | 'requests' | 'search'
const POLL_MS = 20_000

/** Mounted only inside the cabinet after its login, ban and second-factor gates. */
export function FriendsPanel() {
  const { t } = useI18n()
  const [data, setData] = useState<SocialOverview | null>(null)
  const [tab, setTab] = useState<Tab>('friends')
  const [error, setError] = useState<SocialErrorCode | null>(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [query, setQuery] = useState('')
  const [players, setPlayers] = useState<SocialPlayer[] | null>(null)
  const [notice, setNotice] = useState(false)
  const mounted = useRef(true)
  const searchVersion = useRef(0)
  const lock = useRef(false)
  const load = useCallback(async () => {
    try {
      const next = await backend.socialOverview()
      if (mounted.current) setData(next)
    } catch (e) {
      // Never retain a previously unlocked graph after an authorization failure.
      if (mounted.current) setData(null)
      throw e
    }
  }, [])
  useEffect(() => {
    mounted.current = true
    load().catch((e) => { if (mounted.current) setError(socialError(e)) }).finally(() => { if (mounted.current) setLoading(false) })
    // Live list: pick up requests sent or accepted in the launcher without a manual refresh.
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible' || lock.current) return
      lock.current = true
      load().then(() => { if (mounted.current) setError(null) }).catch((e) => { if (mounted.current) setError(socialError(e)) })
        .finally(() => { lock.current = false })
    }, POLL_MS)
    return () => { mounted.current = false; window.clearInterval(timer) }
  }, [load])
  const refresh = async () => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null); setNotice(false)
    try { await load() } catch (e) { if (mounted.current) setError(socialError(e)) }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  const act = async (operation: () => Promise<void>) => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(null); setNotice(false)
    try {
      await operation()
      await load()
      if (mounted.current) setNotice(true)
    } catch (e) {
      if (mounted.current) setError(socialError(e))
      // Refresh even after a stale request/duplicate or a failed refresh after a write.
      await load().catch(() => {})
    } finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  const search = async (event: FormEvent) => {
    event.preventDefault()
    if (lock.current) return
    lock.current = true; const version = ++searchVersion.current
    setBusy(true); setError(null); setPlayers(null); setNotice(false)
    try {
      const results = await backend.searchPlayers(query)
      if (mounted.current && searchVersion.current === version) setPlayers(results)
    } catch (e) { if (mounted.current && searchVersion.current === version) setError(socialError(e)) }
    finally { lock.current = false; if (mounted.current) setBusy(false) }
  }
  const rows = data?.requests ?? []
  const me = data?.me ?? ''
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const friends = rows.filter((r) => r.status === 'accepted')
  const incoming = rows.filter((r) => r.status === 'pending' && same(r.receiver, me))
  const outgoing = rows.filter((r) => r.status === 'pending' && same(r.sender, me))
  const button = (label: string, operation: () => Promise<void>, primary = false) =>
    <button type="button" className={`btn btn--small${primary ? '' : ' btn--ghost'}`} disabled={busy} onClick={() => { void act(operation) }}>{label}</button>
  const person = (name: string, actions: ReactNode, player?: SocialPlayer) => (
    <li className="friends__person" key={name.toLowerCase()}>
      <Avatar url={player?.avatar_url ?? null} name={player?.display_name || name} size={44} />
      <div className="friends__identity">
        <strong>{player?.display_name || name}</strong>
        <span className="muted">@{name}</span>
        {player && <details><summary>{t('social.profile')}</summary><p>{player.bio || t('social.noBio')}</p></details>}
      </div>
      <div className="friends__actions">{actions}</div>
    </li>
  )
  return (
    <section className="panel friends" aria-labelledby="friends-title" aria-busy={loading || busy}>
      <div className="friends__head">
        <div><span className="status__label">LUNARIX SOCIAL</span><h2 id="friends-title" className="h3">{t('social.title')}</h2></div>
        <button className="btn btn--ghost btn--small" type="button" disabled={loading || busy} onClick={() => { void refresh() }}>{t('social.refresh')}</button>
      </div>
      <p className="muted">{t(backend.mock ? 'social.demo' : 'social.hint')}</p>
      {error && <p className={error === 'backend_pending' ? 'msg msg--pending' : 'msg msg--err'} role={error === 'backend_pending' ? 'status' : 'alert'}>{t(`social.error.${error}`)}</p>}
      {notice && <p className="msg msg--ok" role="status">{t('social.saved')}</p>}
      {loading ? <p role="status">{t('cab.loading')}</p> : data?.linked === false ? (
        <p role="status">{t('social.unlinked')}</p>
      ) : data?.linked ? (
        <>
          <p className="small muted">{t('social.identity', { name: me })}</p>
          <div className="friends__tabs" role="group" aria-label={t('social.title')}>
            {(['friends', 'requests', 'search'] as const).map((id) => <button type="button" key={id} className={`btn btn--small${tab === id ? '' : ' btn--ghost'}`} aria-pressed={tab === id} onClick={() => setTab(id)}>{t(`social.tab.${id}`)}{id === 'friends' ? ` (${friends.length})` : id === 'requests' ? ` (${incoming.length})` : ''}</button>)}
          </div>
          {data.truncated && <p role="status">{t('social.truncated')}</p>}
          {tab === 'friends' && <div><h3 className="friends__heading">{t('social.tab.friends')}</h3>{friends.length ? <ul className="friends__list">{friends.map((r) => person(same(r.sender, me) ? r.receiver : r.sender,
            <details className="friends__confirm"><summary>{t('social.remove')}</summary>{button(t('social.confirmRemove'), () => backend.deleteFriendRequest(r.id))}</details>))}</ul> : <p className="friends__empty">{t('social.emptyFriends')}</p>}</div>}
          {tab === 'requests' && <>
            <div><h3 className="friends__heading">{t('social.incoming')}</h3>{incoming.length ? <ul className="friends__list">{incoming.map((r) => person(r.sender, <>{button(t('social.accept'), () => backend.acceptFriendRequest(r.id), true)}{button(t('social.decline'), () => backend.deleteFriendRequest(r.id))}</>))}</ul> : <p className="friends__empty">{t('social.emptyIncoming')}</p>}</div>
            <div><h3 className="friends__heading">{t('social.outgoing')}</h3>{outgoing.length ? <ul className="friends__list">{outgoing.map((r) => person(r.receiver, <><span className="muted small">{t('social.pending')}</span>{button(t('social.cancel'), () => backend.deleteFriendRequest(r.id))}</>))}</ul> : <p className="friends__empty">{t('social.emptyOutgoing')}</p>}</div>
          </>}
          {tab === 'search' && <>
            <form className="friends__search" onSubmit={(e) => { void search(e) }}>
              <label htmlFor="friends-query">{t('social.searchLabel')}</label>
              <div><input className="redeem__input" id="friends-query" value={query} minLength={2} maxLength={64} onChange={(e) => { searchVersion.current++; setQuery(e.target.value); setPlayers(null) }} autoComplete="off" spellCheck={false} placeholder={t('social.searchPlaceholder')} /><button className="btn btn--small" type="submit" disabled={busy || query.trim().length < 2}>{t('social.find')}</button></div>
              <p className="muted small">{t('social.searchHint')}</p>
            </form>
            {players && (players.length ? <ul className="friends__list">{players.map((p) => {
              const relation = relationship(rows, me, p.username)
              return person(p.username, relation.kind === 'friend' ? <span className="msg--ok">{t('social.isFriend')}</span>
                : relation.kind === 'incoming' ? button(t('social.accept'), () => backend.acceptFriendRequest(relation.row!.id), true)
                  : relation.kind === 'outgoing' ? <span className="muted">{t('social.pending')}</span>
                    : button(t('social.add'), () => backend.sendFriendRequest(p.username), true), p)
            })}</ul> : <p className="friends__empty" role="status">{t('social.noResults')}</p>)}
          </>}
        </>
      ) : null}
    </section>
  )
}
