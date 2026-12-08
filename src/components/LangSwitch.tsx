import { motion } from 'framer-motion'
import { LANGS } from '../i18n/dict'
import { useI18n } from '../i18n/context'

export function LangSwitch() {
  const { lang, setLang, t } = useI18n()
  return (
    <div className="lang" role="group" aria-label={t('lang.label')}>
      {LANGS.map((l) => (
        <button key={l} type="button" className="lang__btn" aria-pressed={lang === l} onClick={() => setLang(l)}>
          {lang === l && <motion.span layoutId="lang-pill" className="lang__pill" transition={{ type: 'spring', stiffness: 500, damping: 34 }} />}
          <span className="lang__txt">{l.toUpperCase()}</span>
        </button>
      ))}
    </div>
  )
}
