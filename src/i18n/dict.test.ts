import { describe, expect, it } from 'vitest'
import { DICTS, translate } from './dict'

describe('i18n', () => {
  it('every language has every key, non-empty', () => {
    const keys = Object.keys(DICTS.ua)
    for (const d of Object.values(DICTS)) for (const k of keys) expect(d[k as keyof typeof d]?.length, k).toBeGreaterThan(0)
  })
  it('uses the contract wording', () => {
    expect(translate('ua', 'status.lifetime')).toBe('Назавжди')
    expect(translate('en', 'status.lifetime')).toBe('Forever')
    expect(translate('ua', 'status.active', { n: 12 })).toBe('Лишилось 12 дн.')
    expect(translate('ua', 'status.none')).toBe('Підписки немає')
  })
})
