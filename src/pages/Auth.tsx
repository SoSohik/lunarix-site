import { AnimatePresence, motion } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { backend } from '../lib/api'

export function Auth() {
  const { t } = useI18n()
  const { user, ready } = useAuth()
  const nav = useNavigate()
  const [mode, setMode] = useState<'login' | 'signup'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [username, setUsername] = useState('')
  const [msg, setMsg] = useState<{ kind: 'err' | 'ok'; text: string } | null>(null)
  const [busy, setBusy] = useState(false)

  if (ready && user) return <Navigate to="/cabinet" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const r = mode === 'login' ? await backend.signIn(email, password) : await backend.signUp(email, password, username)
    setBusy(false)
    if (!r.ok) { setMsg({ kind: 'err', text: t(`auth.err.${r.error}` as Key) || t('auth.err.generic') }); return }
    if (r.needsConfirm) { setMsg({ kind: 'ok', text: t('auth.confirm') }); setMode('login'); return }
    nav('/cabinet')
  }

  return (
    <section className="auth">
      <motion.div className="auth__card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}>
        <img className="auth__logo" src={`${import.meta.env.BASE_URL}icon.png`} alt="" width={72} height={72} />
        <div className="tabs" role="tablist">
          {(['login', 'signup'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} className="tabs__btn" onClick={() => { setMode(m); setMsg(null) }}>
              {mode === m && <motion.span layoutId="auth-tab" className="tabs__pill" />}
              <span>{t(m === 'login' ? 'auth.login' : 'auth.signup')}</span>
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="form">
          <AnimatePresence initial={false}>
            {mode === 'signup' && (
              <motion.label key="u" className="field" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
                <span>{t('auth.username')}</span>
                <input value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} maxLength={16} pattern="[A-Za-z0-9_]{3,16}" autoComplete="username" />
              </motion.label>
            )}
          </AnimatePresence>
          <label className="field">
            <span>{t('auth.email')}</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>{t('auth.password')}</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
          {msg && <p className={`msg msg--${msg.kind}`} role="alert">{msg.text}</p>}
          <button className="btn btn--big" type="submit" disabled={busy}>
            {t(mode === 'login' ? 'auth.submitLogin' : 'auth.submitSignup')}
          </button>
          <p className="muted small">{t('auth.same')}</p>
        </form>
      </motion.div>
    </section>
  )
}
