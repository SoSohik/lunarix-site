import { useEffect, useState } from 'react'
import { backend } from './api'
import type { Plan } from './api/types'
import { sortPlans } from './subscription'

export function usePlans() {
  const [plans, setPlans] = useState<Plan[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let alive = true
    backend.getPlans().then((p) => alive && setPlans(sortPlans(p))).catch(() => alive && setFailed(true))
    return () => { alive = false }
  }, [])
  return { plans, failed }
}
