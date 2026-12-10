import { motion } from 'framer-motion'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { planName } from '../lib/planName'
import { AccountPanel } from '../components/AccountPanel'
import { FriendsPanel } from '../components/FriendsPanel'
import { Avatar } from '../components/Avatar'
import { BanScreen } from '../components/BanScreen'
import { Icon } from '../components/Icon'
import { ProfileEditor } from '../components/ProfileEditor'
import { SecurityPanel } from '../components/SecurityPanel'
import { Toast } from '../components/Toast'
import { TwoFactorGate } from '../components/TwoFactorGate'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import type { Ban, Profile, SubscriptionStatus, TwoFactorState } from '../lib/api/types'
import { LAUNCHER_URL } from '../lib/config'
import { shownName } from '../lib/profile'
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
  const [profile, setProfile] = useState<Profile | null>(null)
  const [profileErr, setProfileErr] = useState(false)

  const load = useCallback(() => {
    backend.mySubscription().then((s) => { setSub(s); setLoadErr(false) }).catch(() => setLoadErr(true))
  }, [])
  const userId = user?.id
  // null / other uid = not checked yet for this user.
  const [ban, setBan] = useState<{ uid: string; ban: Ban | null } | null>(null)
  useEffect(() => {
    if (!userId) return
    let alive = true
    backend.myBan().then((b) => { if (alive) setBan({ uid: userId, ban: b }) }).catch(() => { if (alive) setBan({ uid: userId, ban: null }) })
    return () => { alive = false }
  }, [userId])
  const [tfa, setTfa] = useState<{ uid: string; state: TwoFactorState } | null>(null)
  const loadTfa = useCallback(() => {
    if (!userId) return
    const failOpen = { totp: false, email: false, satisfied: true }
    backend.twoFactorState().then((st) => setTfa({ uid: userId, state: st })).catch(() => setTfa({ uid: userId, state: failOpen }))
  }, [userId])
  useEffect(() => { loadTfa() }, [loadTfa])
  const unlocked = !!tfa && tfa.uid === userId && tfa.state.satisfied
  useEffect(() => { if (unlocked) load() }, [unlocked, load])
  useEffect(() => {
    if (!userId || !unlocked) return
    let alive = true
    backend.getProfile().then((p) => { if (alive) { setProfile(p); setProfileErr(false) } }).catch(() => { if (alive) setProfileErr(true) })
    return () => { alive = false }
  }, [userId, unlocked])

  if (ready && !user) return <Navigate to="/auth" replace />
  if (!user || ban?.uid !== user.id) return <section className="cabinet"><p className="muted">{t('cab.loading')}</p></section>
  if (ban.ban) return <BanScreen ban={ban.ban} />
  if (tfa?.uid !== user.id) return <section className="cabinet"><p className="muted">{t('cab.loading')}</p></section>
  if (!tfa.state.satisfied) return <TwoFactorGate state={tfa.state} onPassed={loadTfa} />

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

  const fallback = user.username || user.email
  const name = shownName(profile, fallback)
  const handle = profile ? profile.username : user.username || null
  return (
    <section className="cabinet">
      <motion.div className="cabhead" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <Avatar url={profile?.avatar_url ?? null} name={name} size={64} />
        <div className="cabhead__txt">
          <h1 className="cabhead__hello">{t('cab.hello', { name })}</h1>
          {handle && <p className="cabhead__handle">@{handle}</p>}
        </div>
        <button type="button" className="btn btn--ghost btn--small cabhead__logout" onClick={() => backend.signOut()}>{t('cab.logout')}</button>
      </motion.div>
      <div className="cabinet__grid">
        <FriendsPanel key={user.id} />
        <motion.div className={`status status--${kind}`} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5 }}>
          <span className="status__label">{t('cab.status')}</span>
          {sub || loadErr ? (
            <motion.p key={headline} className="status__value" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}>
              {loadErr ? '—' : headline}
            </motion.p>
          ) : <p className="status__value muted">…</p>}
          <p className="status__hint">{loadErr ? t('cab.err.generic') : hint}</p>
          {sub?.plan && kind !== 'none' && <p className="status__plan">{t('cab.plan', { plan: planName(t, sub.plan) })}</p>}
          <div className="status__actions">
            <a className="btn btn--big" href={LAUNCHER_URL}><Icon name="download" />{t('cab.download')}</a>
          </div>
        </motion.div>

        <motion.form className="panel" onSubmit={redeem} initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.05 }}>
          <h2 className="h3">{t('cab.redeem')}</h2>
          <p className="muted">{t('cab.redeemHint')}</p>
          <div className="redeem">
            <input aria-label={t('cab.redeem')} className="redeem__input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXX-XXXX-XXXX" autoComplete="off" spellCheck={false} />
            <button className="btn" type="submit" disabled={busy || !code.trim()}>{t('cab.redeemBtn')}</button>
          </div>
          {msg && <p className={`msg msg--${msg.kind}`} role="alert">{'n' in msg ? t(msg.key, { n: msg.n }) : t(msg.key)}</p>}
        </motion.form>

        <motion.div className="panel" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.1 }}>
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

        {profile
          ? <ProfileEditor key={user.id} profile={profile} fallbackName={fallback} onSaved={(p, ok) => { setProfile(p); if (ok) toast.show(t('prof.saved')) }} />
          : <div className="panel profile profile--empty"><h2 className="h3">{t('prof.title')}</h2><p className="muted">{profileErr ? t('cab.err.generic') : t('cab.loading')}</p></div>}
        <AccountPanel key={user.email} email={user.email} />
        <SecurityPanel state={tfa.state} onChange={loadTfa} />
      </div>
      <Toast text={toast.text} />
    </section>
  )
}
