import { motion } from 'framer-motion'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import type { Ban } from '../lib/api/types'
import { banUntil } from '../lib/profile'

const LOCALE = { ua: 'uk-UA', en: 'en-US', ru: 'ru-RU' } as const

/** Shown instead of the whole account area while the account is banned. */
export function BanScreen({ ban }: { ban: Ban }) {
  const { t, lang } = useI18n()
  const until = banUntil(ban, LOCALE[lang])
  return (
    <section className="ban">
      <motion.div className="ban__card" role="alert" initial={{ opacity: 0, y: 24, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 220, damping: 24 }}>
        <span className="ban__icon" aria-hidden="true">!</span>
        <h1 className="ban__title">{t('ban.title')}</h1>
        <dl className="ban__facts">
          {ban.reason && (<div><dt>{t('ban.reason')}</dt><dd>{ban.reason}</dd></div>)}
          <div><dt>{t('ban.until')}</dt><dd>{until ?? t('ban.forever')}</dd></div>
        </dl>
        <p className="muted">{t('ban.hint')}</p>
        <button type="button" className="btn btn--ghost" onClick={() => backend.signOut()}>{t('cab.logout')}</button>
      </motion.div>
    </section>
  )
}
