import { motion } from 'framer-motion'
import { useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { backend } from '../lib/api'
import { useEmailCheck } from '../lib/useEmailCheck'
import { CodeStep } from './CodeStep'
import { Icon } from './Icon'

type Msg = { kind: 'ok' | 'err'; key: Key } | null

/** Sign-in details: change email (only to an address no other account uses) and password. */
export function AccountPanel({ email }: { email: string }) {
  const { t } = useI18n()
  const [nextEmail, setNextEmail] = useState(email)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState<'email' | 'pw' | null>(null)
  const [emailMsg, setEmailMsg] = useState<Msg>(null)
  const [pwMsg, setPwMsg] = useState<Msg>(null)
  const check = useEmailCheck(nextEmail, email)
  const [pending, setPending] = useState<string | null>(null)

  const saveEmail = async (e: FormEvent) => {
    e.preventDefault()
    if (check !== 'free') return
    setBusy('email'); setEmailMsg(null)
    try {
      const r = await backend.changeEmail(nextEmail)
      if (!r.ok) setEmailMsg({ kind: 'err', key: `acc.err.${r.error}` })
      else if (r.needsConfirm) setPending(nextEmail.trim().toLowerCase())
      else setEmailMsg({ kind: 'ok', key: 'acc.emailOk' })
    } catch { setEmailMsg({ kind: 'err', key: 'acc.err.generic' }) } finally { setBusy(null) }
  }
  const savePw = async (e: FormEvent) => {
    e.preventDefault()
    if (pw !== pw2) { setPwMsg({ kind: 'err', key: 'acc.err.mismatch' }); return }
    setBusy('pw'); setPwMsg(null)
    try {
      const r = await backend.changePassword(pw)
      if (!r.ok) setPwMsg({ kind: 'err', key: `acc.err.${r.error}` })
      else { setPwMsg({ kind: 'ok', key: 'acc.pwOk' }); setPw(''); setPw2('') }
    } catch { setPwMsg({ kind: 'err', key: 'acc.err.generic' }) } finally { setBusy(null) }
  }

  return (
    <motion.div className="panel account" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, delay: 0.2 }}>
      <h2 className="h3 account__title">{t('acc.title')}</h2>
      {pending ? (
        <div className="account__form">
          <CodeStep title={t('acc.codeTitle')} hint={t('acc.codeHint', { email: pending })} cta={t('code.confirm')} startCooldown
            onVerify={(c) => backend.confirmEmailChange(pending, c)}
            onResend={() => backend.resendEmailChange(pending)}
            onBack={() => setPending(null)} />
        </div>
      ) : (
      <form className="account__form" onSubmit={saveEmail}>
        <label className="field">
          <span>{t('auth.email')}</span>
          <input type="email" value={nextEmail} onChange={(e) => setNextEmail(e.target.value)} autoComplete="email"
            aria-describedby="email-check" aria-invalid={check === 'taken' || check === 'invalid'} />
          <small id="email-check" className={`field__hint namecheck namecheck--${check ?? 'idle'}`} aria-live="polite">
            {check === 'free' && <Icon name="check" size={14} />}
            {t(check ? (`acc.email.${check}` as Key) : 'acc.emailHint')}
          </small>
        </label>
        {emailMsg && <p className={`msg msg--${emailMsg.kind}`} role="alert">{t(emailMsg.key)}</p>}
        <button className="btn btn--ghost" type="submit" disabled={busy !== null || check !== 'free'}>{t('acc.emailBtn')}</button>
      </form>
      )}
      <form className="account__form" onSubmit={savePw}>
        <label className="field">
          <span>{t('acc.newPw')}</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} minLength={6} autoComplete="new-password" required />
        </label>
        <label className="field">
          <span>{t('acc.repeatPw')}</span>
          <input type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} minLength={6} autoComplete="new-password" required />
        </label>
        {pwMsg && <p className={`msg msg--${pwMsg.kind}`} role="alert">{t(pwMsg.key)}</p>}
        <button className="btn btn--ghost" type="submit" disabled={busy !== null || pw.length < 6}>{t('acc.pwBtn')}</button>
      </form>
    </motion.div>
  )
}
