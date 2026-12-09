import { useState } from 'react'
import { motion } from 'framer-motion'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import type { CodeResult, TwoFactorState } from '../lib/api/types'
import { CodeStep } from './CodeStep'
import { LogoMark } from './Logo'

/** Login step 2: the session is locked until it passes the user's second factor. */
export function TwoFactorGate({ state, onPassed }: { state: TwoFactorState; onPassed: () => void }) {
  const { t } = useI18n()
  const app = state.totp
  const [sent, setSent] = useState<CodeResult | null>(null)
  const send = async () => { const r = await backend.sendEmailCode(); setSent(r); return r }
  const verify = async (code: string) => {
    const r = app ? await backend.verifyTotp(code) : await backend.verifyEmailCode(code, false)
    if (r.ok) onPassed()
    return r
  }
  return (
    <section className="auth">
      <div className="auth__blob auth__blob--a" aria-hidden="true" />
      <motion.div className="auth__card" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }}>
        <LogoMark size={64} className="auth__logo" />
        {app || sent?.ok ? (
          <CodeStep title={t(app ? 'tfa.gate.app' : 'tfa.gate.email')} hint={t(app ? 'tfa.gate.appHint' : 'tfa.gate.emailHint')}
            cta={t('tfa.gate.verify')} onVerify={verify} onResend={app ? undefined : send} startCooldown={!app}
            onBack={() => backend.signOut()} />
        ) : (
          <div className="codestep">
            <h2 className="h3">{t('tfa.gate.email')}</h2>
            <p className="muted small">{t('tfa.gate.sendHint')}</p>
            {sent && !sent.ok && <p className="msg msg--err" role="alert">{t(`code.err.${sent.error}`)}</p>}
            <button type="button" className="btn btn--big" onClick={send}>{t('tfa.gate.send')}</button>
            <div className="codestep__links">
              <button type="button" className="btn btn--small btn--quiet" onClick={() => backend.signOut()}>{t('code.back')}</button>
            </div>
          </div>
        )}
      </motion.div>
    </section>
  )
}
