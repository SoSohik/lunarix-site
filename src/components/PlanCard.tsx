import { motion } from 'framer-motion'
import { planName } from '../lib/planName'
import { useI18n } from '../i18n/context'
import type { Plan } from '../lib/api/types'
import { formatPrice } from '../lib/subscription'


export function PlanCard({ plan, index, onBuy, busy }: { plan: Plan; index: number; onBuy: (p: Plan) => void; busy?: boolean }) {
  const { t, lang } = useI18n()
  const forever = plan.days === null
  return (
    <motion.article className={`plan${forever ? ' plan--forever' : ''}`}
      initial={{ opacity: 0, y: 40 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-40px' }}
      transition={{ duration: 0.6, delay: index * 0.08, ease: [0.16, 1, 0.3, 1] }}
      whileHover={{ y: -8 }}>
      {forever && <span className="plan__tag">{t('pricing.best')}</span>}
      <h3 className="plan__name">{forever ? '∞' : plan.days}</h3>
      <p className="plan__sub">{forever ? t('plan.lifetime') : planName(t, plan.id)}</p>
      <p className="plan__price">{formatPrice(plan.price_uah, lang)}</p>
      <p className="plan__note">{plan.price_uah === null ? t('pricing.soonPrice') : forever ? t('plan.forever') : t('plan.days', { n: plan.days ?? 0 })}</p>
      <button type="button" className={`btn ${forever ? '' : 'btn--ghost'}`} onClick={() => onBuy(plan)} disabled={busy}>
        {t('pricing.buy')}
      </button>
    </motion.article>
  )
}
