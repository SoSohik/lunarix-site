import { motion, useReducedMotion } from 'framer-motion'
import { useI18n } from '../i18n/context'
import { LogoMark } from './Logo'

/** Hero visual: the crescent sticker on soft candy blobs with three floating feature chips. */
export function HeroArt() {
  const { t } = useI18n()
  const reduce = useReducedMotion()
  const float = (d: number, y = 10) => (reduce ? {} : {
    animate: { y: [0, -y, 0] },
    transition: { duration: 5 + d, repeat: Infinity, ease: 'easeInOut' as const, delay: d },
  })
  return (
    <div className="heroart" aria-hidden="true">
      <motion.div className="heroart__blob heroart__blob--a" {...(reduce ? {} : { animate: { scale: [1, 1.12, 1], x: [0, 20, 0] }, transition: { duration: 14, repeat: Infinity, ease: 'easeInOut' } })} />
      <motion.div className="heroart__blob heroart__blob--b" {...(reduce ? {} : { animate: { scale: [1.1, 1, 1.1], y: [0, -24, 0] }, transition: { duration: 17, repeat: Infinity, ease: 'easeInOut' } })} />
      <motion.div className="heroart__sticker"
        initial={{ opacity: 0, scale: 0.7, rotate: -20 }} animate={{ opacity: 1, scale: 1, rotate: -6 }}
        transition={{ type: 'spring', stiffness: 120, damping: 14, delay: 0.1 }}>
        <motion.div {...(reduce ? {} : { animate: { rotate: [-3, 3, -3] }, transition: { duration: 7, repeat: Infinity, ease: 'easeInOut' } })}>
          <LogoMark size={420} className="heroart__mark" />
        </motion.div>
      </motion.div>
      <motion.span className="chip chip--lime heroart__chip heroart__chip--1" {...float(0)}>{t('hero.chip1')}</motion.span>
      <motion.span className="chip chip--pink heroart__chip heroart__chip--2" {...float(1.2, 14)}>{t('hero.chip2')}</motion.span>
      <motion.span className="chip chip--lilac heroart__chip heroart__chip--3" {...float(0.6, 8)}>{t('hero.chip3')}</motion.span>
    </div>
  )
}
