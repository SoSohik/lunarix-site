import { useI18n } from '../i18n/context'
import { RELEASES_URL } from '../lib/config'

export function Footer() {
  const { t } = useI18n()
  return (
    <footer className="footer">
      <span className="footer__brand">LUNARIX © {new Date().getFullYear()}</span>
      <a href={RELEASES_URL} target="_blank" rel="noreferrer">GitHub releases</a>
      <span className="footer__note">{t('footer.note')}</span>
    </footer>
  )
}
