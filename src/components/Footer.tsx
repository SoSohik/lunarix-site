import { useI18n } from '../i18n/context'
import { RELEASES_URL } from '../lib/launcher'
import { Wordmark } from './Logo'

export function Footer() {
  const { t } = useI18n()
  return (
    <footer className="footer">
      <Wordmark />
      <span className="footer__copy">© {new Date().getFullYear()}</span>
      <a href={RELEASES_URL} target="_blank" rel="noreferrer">GitHub releases</a>
      <span className="footer__note">{t('footer.note')}</span>
    </footer>
  )
}
