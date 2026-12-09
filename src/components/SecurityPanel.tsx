import { motion } from 'framer-motion'
import { useState } from 'react'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { backend } from '../lib/api'
import type { TotpEnrollment, TwoFactorState } from '../lib/api/types'
import { CodeStep } from './CodeStep'

type Mode = 'idle' | 'app' | 'email'

/** 2FA settings: authenticator app OR code to email, one at a time. */
export function SecurityPanel({ state, onChange }: { state: TwoFactorState; onChange: () => void }) {
  const { t } = useI18n()
  const [mode, setMode] = useState<Mode>('idle')
  const [enroll, setEnroll] = useState<TotpEnrollment | null>(null)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; key: Key } | null>(null)
  const [busy, setBusy] = useState(false)

  const startApp = async () => {
    setBusy(true); setMsg(null)
    try { setEnroll(await backend.enrollTotp()); setMode('app') } catch { setMsg({ kind: 'err', key: 'code.err.generic' }) } finally { setBusy(false) }
  }
  const startEmail = async () => {
    setBusy(true); setMsg(null)
    const r = await backend.sendEmailCode()
    setBusy(false)
    if (r.ok) setMode('email'); else setMsg({ kind: 'err', key: `code.err.${r.error}` as Key })
  }
  const done = (key: Key) => { setMode('idle'); setEnroll(null); setMsg({ kind: 'ok', key }); onChange() }
  const disable = async () => {
    setBusy(true); setMsg(null)
    const r = state.totp ? await backend.disableTotp() : await backend.disableEmail2fa()
    setBusy(false)
    if (r.ok) done('tfa.off'); else setMsg({ kind: 'err', key: `code.err.${r.error}` as Key })
  }
  const current: Key = state.totp ? 'tfa.state.app' : state.email ? 'tfa.state.email' : 'tfa.state.off'

  return (
    <motion.div className="panel security" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.25 }}>
      <div className="security__head">
        <div>
          <h2 className="h3">{t('tfa.title')}</h2>
          <p className="muted small">{t('tfa.hint')}</p>
        </div>
        <span className={`chip ${state.totp || state.email ? 'chip--lime' : 'chip--pink'}`}>{t(current)}</span>
      </div>
      {mode === 'idle' && (
        <div className="security__options">
          {state.totp || state.email ? (
            <button type="button" className="btn btn--ghost" disabled={busy} onClick={disable}>{t('tfa.disable')}</button>
          ) : (
            <>
              <button type="button" className="option" disabled={busy} onClick={startApp}>
                <strong>{t('tfa.app')}</strong><span>{t('tfa.appHint')}</span>
              </button>
              <button type="button" className="option" disabled={busy} onClick={startEmail}>
                <strong>{t('tfa.email')}</strong><span>{t('tfa.emailHint')}</span>
              </button>
            </>
          )}
        </div>
      )}
      {mode === 'app' && enroll && (
        <div className="security__enroll">
          <div className="qr"><img src={enroll.qr} alt={t('tfa.qrAlt')} width={184} height={184} /></div>
          <div className="security__steps">
            <p className="small">{t('tfa.scan')}</p>
            <p className="small faint">{t('tfa.secret')} <code className="secret">{enroll.secret}</code></p>
            <CodeStep title={t('tfa.confirmApp')} hint={t('tfa.confirmAppHint')} cta={t('tfa.enable')}
              onVerify={async (c) => { const r = await backend.confirmTotp(enroll.factorId, c); if (r.ok) done('tfa.onApp'); return r }}
              onBack={() => { setMode('idle'); setEnroll(null) }} />
          </div>
        </div>
      )}
      {mode === 'email' && (
        <CodeStep title={t('tfa.confirmEmail')} hint={t('tfa.confirmEmailHint')} cta={t('tfa.enable')} startCooldown
          onVerify={async (c) => { const r = await backend.verifyEmailCode(c, true); if (r.ok) done('tfa.onEmail'); return r }}
          onResend={() => backend.sendEmailCode()} onBack={() => setMode('idle')} />
      )}
      {msg && <p className={`msg msg--${msg.kind}`} role="alert">{t(msg.key)}</p>}
    </motion.div>
  )
}
