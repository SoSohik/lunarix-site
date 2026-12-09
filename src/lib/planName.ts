import type { useI18n } from '../i18n/context'
import type { Key } from '../i18n/dict'

export function planName(t: ReturnType<typeof useI18n>['t'], id: string | null): string {
  if (!id) return '—'
  const k = `plan.${id}` as Key
  const s = t(k)
  return s === k ? id : s
}
