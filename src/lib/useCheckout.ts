import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/context'
import { useI18n } from '../i18n/context'
import { backend } from './api'
import type { Plan } from './api/types'

/** Buy button: needs login; calls the create-checkout placeholder, else shows "coming soon". */
export function useCheckout(showToast: (s: string) => void) {
  const { user } = useAuth()
  const { t } = useI18n()
  const nav = useNavigate()
  const [busy, setBusy] = useState(false)
  const buy = async (plan: Plan) => {
    if (!user) { nav('/auth'); return }
    setBusy(true)
    try {
      const r = await backend.createCheckout(plan.id)
      if (r.kind === 'redirect') window.location.assign(r.url)
      else showToast(t('cab.soon'))
    } finally { setBusy(false) }
  }
  return { buy, busy }
}
