import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { backend } from '../lib/api'
import { LangSwitch } from './LangSwitch'

export function Header() {
  const { t } = useI18n()
  const { user } = useAuth()
  return (
    <header className="header">
      <Link to="/" className="brand" aria-label="Lunarix">
        <img src={`${import.meta.env.BASE_URL}icon.png`} alt="" width={36} height={36} />
        <span>LUNARIX</span>
      </Link>
      <nav className="header__nav">
        <Link to="/#features">{t('nav.features')}</Link>
        <Link to="/#pricing">{t('nav.pricing')}</Link>
      </nav>
      <div className="header__end">
        {backend.mock && <span className="demo" title={t('demo.hint')}>{t('demo.badge')}</span>}
        <LangSwitch />
        <NavLink to={user ? '/cabinet' : '/auth'} className="btn btn--small">
          {user ? t('nav.cabinet') : t('nav.login')}
        </NavLink>
      </div>
    </header>
  )
}
