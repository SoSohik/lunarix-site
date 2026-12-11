import { motion } from 'framer-motion'
import { lazy, Suspense, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { HeroArt } from '../components/HeroArt'
import { Icon, type IconName } from '../components/Icon'
import { Marquee } from '../components/Marquee'
import { PlanCard } from '../components/PlanCard'
import { Reveal } from '../components/Reveal'
import { Toast } from '../components/Toast'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { LauncherDownload } from '../components/LauncherDownload'
import { useCheckout } from '../lib/useCheckout'
import { usePlans } from '../lib/usePlans'
import { useToast } from '../lib/useToast'

const FEATURES: { id: 'f1' | 'f2' | 'f3' | 'f4'; icon: IconName }[] = [
  { id: 'f1', icon: 'grid' }, { id: 'f2', icon: 'hud' }, { id: 'f3', icon: 'cloud' }, { id: 'f4', icon: 'wand' },
]
const ease = [0.2, 0.8, 0.2, 1] as const
// The module list is ~60 kB; load it with the section, not with the page shell.
const ClickGuiPreview = lazy(() => import('../components/ClickGuiPreview').then(m => ({ default: m.ClickGuiPreview })))

export function Landing() {
  const { t } = useI18n()
  const { user } = useAuth()
  const { plans, failed } = usePlans()
  const toast = useToast()
  const { buy, busy } = useCheckout(toast.show)
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) { window.scrollTo(0, 0); return }
    document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' })
  }, [hash])

  return (
    <>
      <section className="hero">
        <div className="hero__copy">
          <motion.p className="chip chip--soft" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}>
            {t('hero.kicker')}
          </motion.p>
          <h1 className="hero__title">
            {[t('hero.title1'), t('hero.title2')].map((w, i) => (
              <span className="hero__line" key={i}>
                <motion.span initial={{ y: '110%', rotate: 4 }} animate={{ y: 0, rotate: 0 }} transition={{ type: 'spring', stiffness: 160, damping: 20, delay: 0.1 + i * 0.1 }}>
                  {w}
                </motion.span>
              </span>
            ))}
          </h1>
          <motion.p className="hero__lead" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.35, ease }}>
            {t('hero.lead')}
          </motion.p>
          <motion.div className="hero__cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, delay: 0.45, ease }}>
            <LauncherDownload className="btn btn--big" />
            <Link className="btn btn--ghost btn--big" to="/#pricing">{t('hero.pricing')}</Link>
          </motion.div>
          <motion.p className="hero__meta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }}>
            {t('hero.meta')}
          </motion.p>
        </div>
        <HeroArt />
      </section>

      <Marquee />

      <section className="section" id="features">
        <Reveal><h2 className="h2">{t('features.title')}</h2></Reveal>
        <ul className="bento">
          {FEATURES.map((f, i) => (
            <Reveal as="li" key={f.id} delay={i * 0.06} className={`tile tile--${f.id}`}>
              <span className="tile__icon"><Icon name={f.icon} size={26} /></span>
              <h3 className="h3">{t(`features.${f.id}.t` as Key)}</h3>
              <p>{t(`features.${f.id}.d` as Key)}</p>
            </Reveal>
          ))}
        </ul>
      </section>

      <section className="section gui-section" id="clickgui">
        <Reveal>
          <h2 className="h2">{t('gui.title')}</h2>
          <p className="lead">{t('gui.lead')}</p>
        </Reveal>
        <Reveal><Suspense fallback={<div className="gui gui--loading" />}><ClickGuiPreview /></Suspense></Reveal>
      </section>

      <section className="section" id="how">
        <Reveal><h2 className="h2">{t('steps.title')}</h2></Reveal>
        <ol className="steps">
          {(['s1', 's2', 's3'] as const).map((s, i) => (
            <Reveal as="li" key={s} delay={i * 0.08} className="step">
              <span className={`step__num step__num--${i + 1}`}>{i + 1}</span>
              <p>{t(`steps.${s}`)}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="section" id="pricing">
        <Reveal>
          <h2 className="h2">{t('pricing.title')}</h2>
          <p className="lead">{t('pricing.lead')}</p>
        </Reveal>
        <div className="plans">
          {failed && <p className="muted">{t('cab.err.generic')}</p>}
          {!plans && !failed && <p className="muted">{t('cab.loading')}</p>}
          {plans?.map((p, i) => <PlanCard key={p.id} plan={p} index={i} onBuy={buy} busy={busy} />)}
        </div>
      </section>

      <section className="section">
        <Reveal className="cta">
          <h2 className="cta__title">{t('cta.title')}</h2>
          <p className="cta__lead">{t('cta.lead')}</p>
          <div className="hero__cta">
            {user
              ? <Link className="btn btn--big" to="/cabinet">{t('nav.cabinet')}</Link>
              : <Link className="btn btn--big" to="/auth">{t('cta.signup')}</Link>}
            <LauncherDownload className="btn btn--ghost btn--big" />
          </div>
        </Reveal>
      </section>
      <Toast text={toast.text} />
    </>
  )
}
