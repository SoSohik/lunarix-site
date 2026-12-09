import { useState, type FormEvent } from 'react'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import type { CodeResult } from '../lib/api/types'
import { useCooldown } from '../lib/useCooldown'
import { CodeInput } from './CodeInput'

/** "Enter the 6-digit code" step: verify + resend with a 60 s cooldown. */
export function CodeStep({ title, hint, onVerify, onResend, onBack, cta, startCooldown }: {
  title: string; hint: string; cta: string
  onVerify: (code: string) => Promise<CodeResult | { ok: false; error: string } | { ok: true }>
  onResend?: () => Promise<CodeResult>
  onBack?: () => void
  startCooldown?: boolean
}) {
  const { t } = useI18n()
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; key: Key; n?: number } | null>(null)
  const cd = useCooldown(startCooldown ? 60 : 0)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (code.length !== 6) return
    setBusy(true); setMsg(null)
    try {
      const r = await onVerify(code)
      if (!r.ok) { setMsg({ kind: 'err', key: `code.err.${'error' in r ? r.error : 'generic'}` as Key }); setCode('') }
    } catch { setMsg({ kind: 'err', key: 'code.err.generic' }) } finally { setBusy(false) }
  }
  const resend = async () => {
    if (!onResend) return
    setMsg(null)
    const r = await onResend()
    if (r.ok) { setMsg({ kind: 'ok', key: 'code.sent' }); cd.start() }
    else if (r.error === 'rate_limited') { setMsg({ kind: 'err', key: 'code.err.rate_limited' }); cd.start(r.retry_after_seconds ?? 60) }
    else setMsg({ kind: 'err', key: `code.err.${r.error}` as Key })
  }
  return (
    <form className="codestep" onSubmit={submit}>
      <h2 className="h3">{title}</h2>
      <p className="muted small">{hint}</p>
      <CodeInput value={code} onChange={setCode} label={title} autoFocus />
      {msg && <p className={`msg msg--${msg.kind}`} role="alert">{t(msg.key)}</p>}
      <button className="btn btn--big" type="submit" disabled={busy || code.length !== 6}>{cta}</button>
      <div className="codestep__links">
        {onResend && (
          <button type="button" className="btn btn--small btn--quiet" onClick={resend} disabled={cd.left > 0}>
            {cd.left > 0 ? t('code.resendIn', { n: cd.left }) : t('code.resend')}
          </button>
        )}
        {onBack && <button type="button" className="btn btn--small btn--quiet" onClick={onBack}>{t('code.back')}</button>}
      </div>
    </form>
  )
}
