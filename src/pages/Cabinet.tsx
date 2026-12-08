import { motion } from 'framer-motion'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { planName } from '../lib/planName'
import { Toast } from '../components/Toast'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import type { SubscriptionStatus } from '../lib/api/types'
import { LAUNCHER_URL } from '../lib/config'
import { formatPrice, normalizeKey, redeemMessage, statusKind, type RedeemMessage } from '../lib/subscription'
import { useCheckout } from '../lib/useCheckout'
import { usePlans } from '../lib/usePlans'
import { useToast } from '../lib/useToast'

export function Cabinet() {
  const { t, lang } = useI18n()
  const { user, ready } = useAuth()
  const [sub, setSub] = useState<SubscriptionStatus | null>(null)
  const [loadErr, setLoadErr] = useState(false)
  const [code, setCode] = useState('')
  const [msg, setMsg] = useState<RedeemMessage | null>(null)
  const [busy, setBusy] = useState(false)
  const { plans } = usePlans()
  const toast = useToast()
  const { buy, busy: buying } = useCheckout(toast.show)

  const load = useCallback(() => {
    backend.mySubscription().then((s) => { setSub(s); setLoadErr(false) }).catch(() => setLoadErr(true))
  }, [])
  useEffect(() => { if (user) load() }, [user, load])

  if (ready && !user) return <Navigate to="/auth" replace />
  if (!user) return <section className="cabinet"><p className="muted">{t('cab.loading')}</p></section>

  const redeem = async (e: FormEvent) => {
    e.preventDefault()
    const c = normalizeKey(code)
    if (!c) return
    setBusy(true); setMsg(null)
    try {
      const r = await backend.redeemKey(c)
      setSub(r)
      const m = redeemMessage(r)
      setMsg(m)
      if (m.kind === 'ok') setCode('')
    } catch {
      setMsg({ kind: 'err', key: 'cab.err.generic' })
    } finally { setBusy(false) }
  }

  const kind = statusKind(sub)
  const headline = kind === 'lifetime' ? t('status.lifetime') : kind === 'active' ? t('status.active', { n: sub!.days_left }) : t('status.none')
  const hint = kind === 'lifetime' ? t('status.lifetimeHint')
    : kind === 'active' && sub?.expires_at ? t('status.until', { date: new Date(sub.expires_at).toLocaleDateString(lang === 'ua' ? 'uk-UA' : lang) })
      : t('status.noneHint')

  return (
    <section className="cabinet">
      <motion.p className="kicker" initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{t('cab.hello', { name: user.username || user.email })}</motion.p>
      <div className="cabinet__grid">
        <motion.div className={`status status--${kind}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <span className="status__label">{t('cab.status')}</span>
          {sub || loadErr ? (
            <motion.h1 key={headline} className="status__value" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              {loadErr ? '—' : headline}
            </motion.h1>
          ) : <h1 className="status__value muted">…</h1>}
          <p className="status__hint">{loadErr ? t('cab.err.generic') : hint}</p>
          {sub?.plan && kind !== 'none' && <p className="status__plan">{t('cab.plan', { plan: planName(t, sub.plan) })}</p>}
          <div className="status__actions">
            <a className="btn" href={LAUNCHER_URL}>{t('cab.download')}</a>
            <button type="button" className="btn btn--ghost" onClick={() => backend.signOut()}>{t('cab.logout')}</button>
          </div>
        </motion.div>

        <motion.form className="panel" onSubmit={redeem} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.1 }}>
          <h2 className="h3">{t('cab.redeem')}</h2>
          <p className="muted">{t('cab.redeemHint')}</p>
          <div className="redeem">
            <input aria-label={t('cab.redeem')} className="redeem__input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} />
            <button className="btn" type="submit" disabled={busy || !code.trim()}>{t('cab.redeemBtn')}</button>
          </div>
          {msg && <p className={`msg msg--${msg.kind}`} role="alert">{'n' in msg ? t(msg.key, { n: msg.n }) : t(msg.key)}</p>}
        </motion.form>

        <motion.div className="panel panel--wide" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.2 }}>
          <h2 className="h3">{t('cab.buy')}</h2>
          <ul className="buylist">
            {plans?.map((p) => (
              <li key={p.id}>
                <span className="buylist__name">{planName(t, p.id)}</span>
                <span className="buylist__price">{formatPrice(p.price_uah, lang)}</span>
                <button type="button" className="btn btn--small btn--ghost" disabled={buying} onClick={() => buy(p)}>{t('pricing.buy')}</button>
              </li>
            ))}
          </ul>
        </motion.div>
      </div>
      <Toast text={toast.text} />
    </section>
  )
}
