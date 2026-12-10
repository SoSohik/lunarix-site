import { describe, expect, it, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createSupabaseCosmetics, equipError, parseLoadout } from './cosmetics'
import { ACCOUNT_COSMETICS_COPY } from '../../i18n/cosmeticsAccount'
const UID = '10000000-0000-0000-0000-000000000001'
const valid = () => ({
  contract_version: 1, revision: 0,
  owned: [{ id: 'fixture-cape', type: 'CAPE', name: '<script>fixture</script>', client_index: 0, catalog_version: 'fixture-v1' }],
  equipped: [],
})
describe('authenticated cosmetics transport', () => {
  it('uses only sealed JWT RPC actions, UID assertion and expected revision', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: valid(), error: null })
    const api = createSupabaseCosmetics({ rpc } as unknown as SupabaseClient)
    await api.cosmeticsOverview(UID)
    await api.equipCosmetic(UID, 'CAPE', 'fixture-cape', 0)
    await api.equipCosmetic(UID, 'CAPE', null, 1)
    expect(rpc.mock.calls).toEqual([
      ['site_cosmetics', { p_action: 'overview', p_expected_uid: UID, p_type: null, p_item_id: null, p_revision: null }],
      ['site_cosmetics', { p_action: 'equip', p_expected_uid: UID, p_type: 'CAPE', p_item_id: 'fixture-cape', p_revision: 0 }],
      ['site_cosmetics', { p_action: 'unequip', p_expected_uid: UID, p_type: 'CAPE', p_item_id: null, p_revision: 1 }],
    ])
  })
  it('fails closed on absent backend, stale ownership, MFA and unknown errors; no write retry', async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: { code: 'PGRST202' } })
    const api = createSupabaseCosmetics({ rpc } as unknown as SupabaseClient)
    await expect(api.cosmeticsOverview(UID)).rejects.toThrow('backend_pending')
    for (const error of ['not_owned','stale_revision','second_factor_required','session_changed']) {
      rpc.mockResolvedValue({ data: { error }, error: null })
      await expect(api.equipCosmetic(UID,'CAPE','fixture-cape',0)).rejects.toThrow(error)
    }
    rpc.mockResolvedValue({ data: null, error: { code: '42501', message: 'PRIVATE SQL' } })
    await expect(api.equipCosmetic(UID,'CAPE','fixture-cape',0)).rejects.toThrow('generic')
    expect(rpc).toHaveBeenCalledTimes(6)
    expect(equipError(new Error('PRIVATE SQL'))).toBe('generic')
  })
  it('bounds and validates response and never trusts invented equipped items', () => {
    expect(parseLoadout(valid()).owned[0].name).toContain('<script>')
    for (const bad of [
      null, {}, { ...valid(), contract_version: 2 }, { ...valid(), revision: -1 },
      { ...valid(), revision: Number.MAX_SAFE_INTEGER + 1 },
      { ...valid(), owned: Array(257).fill(valid().owned[0]) },
      { ...valid(), equipped: [{ type: 'CAPE', item_id: 'not-owned' }] },
      { ...valid(), equipped: [{ type: 'HAT', item_id: 'fixture-cape' }] },
      { ...valid(), owned: [{ ...valid().owned[0], client_index: 256 }] },
      { ...valid(), owned: [{ ...valid().owned[0], type: 'SKIN' }] },
      { ...valid(), owned: [valid().owned[0], valid().owned[0]] },
      { ...valid(), equipped: Array(2).fill({ type: 'CAPE', item_id: 'fixture-cape' }) },
    ]) expect(() => parseLoadout(bad)).toThrow('generic')
  })
  it('has complete UA/EN/RU ownership and honest sync copy', () => {
    for (const copy of Object.values(ACCOUNT_COSMETICS_COPY)) {
      expect(Object.keys(copy).sort()).toEqual(Object.keys(ACCOUNT_COSMETICS_COPY.en).sort())
      for (const value of Object.values(copy)) expect(value.length).toBeGreaterThan(0)
    }
  })
})
