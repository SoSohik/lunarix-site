import { AnimatePresence, motion } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { backend } from '../lib/api'
import { CodeStep } from '../components/CodeStep'
import { LogoMark } from '../components/Logo'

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
  // Email waiting for its 6-digit signup code.
  const [pending, setPending] = useState<string | null>(null)

  if (ready && user) return <Navigate to="/cabinet" replace />

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true); setMsg(null)
    const r = mode === 'login' ? await backend.signIn(email, password) : await backend.signUp(email, password, username)
    setBusy(false)
    if (!r.ok && r.error === 'email_not_confirmed') { await backend.resendSignupCode(email); setPending(email.trim()); return }
    if (!r.ok) { setMsg({ kind: 'err', text: t(`auth.err.${r.error}` as Key) || t('auth.err.generic') }); return }
    if (r.needsConfirm) { setPending(email.trim()); return }
    nav('/cabinet')
  }

  return (
    <section className="auth">
      <div className="auth__blob auth__blob--a" aria-hidden="true" />
      <div className="auth__blob auth__blob--b" aria-hidden="true" />
      <motion.div className="auth__card" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 24 }}>
        <LogoMark size={76} className="auth__logo" />
        {pending ? (
          <CodeStep title={t('code.signupTitle')} hint={t('code.signupHint', { email: pending })} cta={t('code.confirm')} startCooldown
            onVerify={async (c) => { const r = await backend.verifySignupCode(pending, c); if (r.ok) nav('/cabinet'); return r }}
            onResend={() => backend.resendSignupCode(pending)}
            onBack={() => { setPending(null); setMode('login') }} />
        ) : (<>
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
        </>)}
      </motion.div>
    </section>
  )
}
