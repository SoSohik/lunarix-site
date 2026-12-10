import { contentCopy } from '../i18n/content'
import { motion } from 'framer-motion'
import { useCallback, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { chatCopy } from '../i18n/chat'
import { useI18n } from '../i18n/context'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { backend } from '../lib/api'
import { LauncherDownload } from './LauncherDownload'
import { Drawer } from './Drawer'
import { Icon, type IconName } from './Icon'
import { LangSwitch } from './LangSwitch'
import { Wordmark } from './Logo'

const drawerItem = {
  hidden: { opacity: 0, x: 16 },
  show: (i: number) => ({ opacity: 1, x: 0, transition: { delay: 0.06 + i * 0.03, duration: 0.3 } }),
}

export function Header() {
  const { t, lang } = useI18n()
  const { user } = useAuth()
  const { pathname, hash } = useLocation()
  const [open, setOpen] = useState(false)
  const menuBtn = useRef<HTMLButtonElement>(null)
  const close = useCallback(() => setOpen(false), [])

  const items: { to: string; icon: IconName; label: string; active: boolean }[] = [
    { to: '/', icon: 'home', label: t('nav.home'), active: pathname === '/' && !hash },
    { to: '/chat', icon: 'spark', label: chatCopy[lang].title, active: pathname === '/chat' },
    { to: '/#features', icon: 'spark', label: t('nav.features'), active: hash === '#features' },
    { to: '/#how', icon: 'steps', label: t('nav.how'), active: hash === '#how' },
    { to: '/cosmetics', icon: 'wand', label: COSMETICS_COPY[lang].nav, active: pathname === '/cosmetics' },
    { to: '/#pricing', icon: 'tag', label: t('nav.pricing'), active: hash === '#pricing' },
    { to: '/content', icon: 'spark', label: contentCopy[lang].nav, active: pathname === '/content' },
    user
      ? { to: '/cabinet', icon: 'user', label: t('nav.cabinet'), active: pathname === '/cabinet' }
      : { to: '/auth', icon: 'user', label: t('nav.login'), active: pathname === '/auth' },
  ]

  return (
    <header className={`header${pathname === '/' ? '' : ' header--app'}`}>
      <div className="header__bar">
        <Link to="/" className="brand" aria-label="Lunarix"><Wordmark /></Link>
        <nav className="header__nav" aria-label="Lunarix">
          <Link to="/chat">{chatCopy[lang].title}</Link>
          <Link to="/#features">{t('nav.features')}</Link>
          <Link to="/cosmetics">{COSMETICS_COPY[lang].nav}</Link>
          <Link to="/#pricing">{t('nav.pricing')}</Link>
          <Link to="/content">{contentCopy[lang].nav}</Link>
        </nav>
        <div className="header__end">
          {backend.mock && <span className="demo" title={t('demo.hint')}>{t('demo.badge')}</span>}
          <Link to={user ? '/cabinet' : '/auth'} className="btn btn--small header__account">
            {user ? t('nav.cabinet') : t('nav.login')}
          </Link>
          <button ref={menuBtn} type="button" className="menubtn" aria-expanded={open} aria-haspopup="dialog"
            onClick={() => setOpen(true)}>
            <Icon name="menu" />
            <span>{t('nav.menu')}</span>
          </button>
        </div>
      </div>
      <Drawer open={open} onClose={close} returnFocus={menuBtn}>
        <nav className="drawer__nav">
          {items.map((it, i) => (
            <motion.div key={it.to} custom={i} variants={drawerItem} initial="hidden" animate="show">
              <Link to={it.to} className="drawer__item" aria-current={it.active ? 'page' : undefined} onClick={close}>
                <span className="drawer__icon"><Icon name={it.icon} /></span>
                {it.label}
              </Link>
            </motion.div>
          ))}
        </nav>
        <motion.div className="drawer__foot" custom={items.length} variants={drawerItem} initial="hidden" animate="show">
          <span className="drawer__label">{t('lang.label')}</span>
          <LangSwitch />
          <LauncherDownload className="btn btn--big drawer__cta" />
        </motion.div>
      </Drawer>
    </header>
  )
}
