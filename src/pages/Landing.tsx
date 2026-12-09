import { motion } from 'framer-motion'
import { useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Moon } from '../components/Moon'
import { PlanCard } from '../components/PlanCard'
import { Reveal } from '../components/Reveal'
import { Toast } from '../components/Toast'
import { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'
import { LAUNCHER_URL } from '../lib/config'
import { useCheckout } from '../lib/useCheckout'
import { usePlans } from '../lib/usePlans'
import { useToast } from '../lib/useToast'

const FEATURES = ['f1', 'f2', 'f3', 'f4'] as const
const ease = [0.16, 1, 0.3, 1] as const

export function Landing() {
  const { t } = useI18n()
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
        <Moon />
        <div className="hero__copy">
          <motion.p className="kicker" initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.6, ease }}>
            {t('hero.kicker')}
          </motion.p>
          <h1 className="hero__title">
            {[t('hero.title1'), t('hero.title2')].map((w, i) => (
              <span className="hero__line" key={i}>
                <motion.span initial={{ y: '105%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease }}>
                  {w}
                </motion.span>
              </span>
            ))}
          </h1>
          <motion.p className="hero__lead" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.45, ease }}>
            {t('hero.lead')}
          </motion.p>
          <motion.div className="hero__cta" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, delay: 0.6, ease }}>
            <a className="btn btn--big" href={LAUNCHER_URL}>{t('hero.download')}</a>
            <Link className="btn btn--ghost btn--big" to="/#pricing">{t('hero.pricing')}</Link>
          </motion.div>
          <motion.p className="hero__meta" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
            {t('hero.meta')}
          </motion.p>
        </div>
      </section>

      <section className="section features" id="features">
        <Reveal><h2 className="h2">{t('features.title')}</h2></Reveal>
        <ol className="features__list">
          {FEATURES.map((f, i) => (
            <Reveal key={f} delay={i * 0.08} className="feature">
              <span className="feature__num">0{i + 1}</span>
              <h3>{t(`features.${f}.t` as Key)}</h3>
              <p>{t(`features.${f}.d` as Key)}</p>
            </Reveal>
          ))}
        </ol>
      </section>

      <section className="section steps">
        <Reveal><h2 className="h2">{t('steps.title')}</h2></Reveal>
        <div className="steps__row">
          {(['s1', 's2', 's3'] as const).map((s, i) => (
            <Reveal key={s} delay={i * 0.1} className="step">
              <span className="step__dot" />
              <p>{t(`steps.${s}`)}</p>
            </Reveal>
          ))}
        </div>
      </section>

      <section className="section pricing" id="pricing">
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
      <Toast text={toast.text} />
    </>
  )
}
