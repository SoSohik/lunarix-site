import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { ACCOUNT_COSMETICS_COPY } from '../i18n/cosmeticsAccount'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { backend } from '../lib/api'
import { equipError, type CosmeticLoadout, type EquipError } from '../lib/api/cosmetics'
import type { CosmeticType } from '../lib/cosmetics'

export function CosmeticsAccountPanel() {
  const { user, ready } = useAuth()
  const { lang } = useI18n()
  const c = ACCOUNT_COSMETICS_COPY[lang]
  return <section className="cos-account" aria-labelledby="cos-account-title">
    <h2 id="cos-account-title" className="h2">{c.title}</h2>
    <p className="muted">{c.hint}</p>
    <p className="small muted">{c.sync}</p>
    {!ready ? <p role="status">{c.loading}</p> : !user
      ? <Link className="btn btn--ghost" to="/auth">{c.login}</Link>
      : <AccountItems key={user.id} ownerId={user.id} />}
  </section>
}

function AccountItems({ ownerId }: { ownerId: string }) {
  const { lang } = useI18n()
  const c = ACCOUNT_COSMETICS_COPY[lang]
  const [data, setData] = useState<CosmeticLoadout | null>(null)
  const [error, setError] = useState<EquipError | null>(null)
  const [busy, setBusy] = useState(true)
  const [saved, setSaved] = useState(false)
  const alive = useRef(false)
  const lock = useRef(false)
  useEffect(() => {
    let current = true
    alive.current = true
    backend.cosmeticsOverview(ownerId).then(d => { if (current) setData(d) })
      .catch(e => { if (current) setError(equipError(e)) })
      .finally(() => { if (current) setBusy(false) })
    return () => { current = false; alive.current = false }
  }, [ownerId])
  async function act(type?: CosmeticType, itemId: string | null = null) {
    if (lock.current || busy) return
    lock.current = true; setBusy(true); setError(null); setSaved(false)
    const revision = data?.revision
    // Disable stale controls after any uncertain failure. Only explicit refresh can unlock.
    setData(null)
    try {
      const next = type && revision !== undefined
        ? await backend.equipCosmetic(ownerId, type, itemId, revision)
        : await backend.cosmeticsOverview(ownerId)
      if (alive.current) { setData(next); setSaved(!!type) }
    } catch (e) { if (alive.current) setError(equipError(e)) }
    finally { lock.current = false; if (alive.current) setBusy(false) }
  }
  return <div aria-busy={busy}>
    {backend.mock && <p className="small muted">{c.demo}</p>}
    <button type="button" className="btn btn--ghost btn--small" disabled={busy} onClick={() => { void act() }}>{c.refresh}</button>
    {busy && <p role="status">{c.loading}</p>}
    {error && <p className={error === 'backend_pending' ? 'msg msg--pending' : 'msg msg--err'} role={error === 'backend_pending' ? 'status' : 'alert'}>{c[error]}</p>}
    {saved && <p className="msg msg--ok" role="status">{c.saved}</p>}
    {data && !data.owned.length && <p role="status">{c.empty}</p>}
    {data && <ul className="cos-account-items">{data.owned.map(item => {
      const equipped = data.equipped.some(e => e.item_id === item.id && e.type === item.type)
      return <li className="cos-account-item" key={item.id}>
        <div><span className="small muted">{COSMETICS_COPY[lang][item.type]}</span><h3 className="h3">{item.name}</h3>
          <p className="small muted">{c.noPreview}</p></div>
        <button type="button" className={`btn btn--small${equipped ? ' btn--ghost' : ''}`} disabled={busy}
          aria-label={`${equipped ? c.unequip : c.equip}: ${item.name}`}
          onClick={() => { void act(item.type, equipped ? null : item.id) }}>{equipped ? `${c.equipped} · ${c.unequip}` : c.equip}</button>
      </li>
    })}</ul>}
  </div>
}
