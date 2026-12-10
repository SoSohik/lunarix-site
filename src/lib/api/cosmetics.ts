import type { SupabaseClient } from '@supabase/supabase-js'
import { COSMETIC_TYPES, type CosmeticType } from '../cosmetics'

export interface OwnedCosmetic {
  id: string; type: CosmeticType; name: string; client_index: number; catalog_version: string
}
export interface CosmeticLoadout {
  contract_version: 1; revision: number; owned: OwnedCosmetic[]
  equipped: { type: CosmeticType; item_id: string }[]
}
export interface CosmeticsBackend {
  cosmeticsOverview(ownerId: string): Promise<CosmeticLoadout>
  equipCosmetic(ownerId: string, type: CosmeticType, itemId: string | null, revision: number): Promise<CosmeticLoadout>
}
export const EQUIP_ERRORS = ['backend_pending', 'not_authenticated', 'second_factor_required', 'session_changed', 'not_owned', 'stale_revision', 'invalid_selection', 'generic'] as const
export type EquipError = typeof EQUIP_ERRORS[number]
export function equipError(error: unknown): EquipError {
  const message = error instanceof Error ? error.message : ''
  return EQUIP_ERRORS.includes(message as EquipError) ? message as EquipError : 'generic'
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max
const kind = (v: unknown): v is CosmeticType => COSMETIC_TYPES.includes(v as CosmeticType)
export function parseLoadout(data: unknown): CosmeticLoadout {
  if (!record(data) || data.contract_version !== 1 || !Number.isSafeInteger(data.revision) || Number(data.revision) < 0
    || !Array.isArray(data.owned) || data.owned.length > 256 || !Array.isArray(data.equipped) || data.equipped.length > 5) throw new Error('generic')
  const owned = data.owned
  if (!owned.every((x: unknown) => record(x) && text(x.id, 96) && kind(x.type) && text(x.name, 96)
    && Number.isInteger(x.client_index) && Number(x.client_index) >= 0 && Number(x.client_index) < 256 && text(x.catalog_version, 96))
    || new Set(owned.map(x => x.id)).size !== owned.length) throw new Error('generic')
  if (!data.equipped.every((x: unknown) => record(x) && kind(x.type) && owned.some(o => o.id === x.item_id && o.type === x.type))
    || new Set(data.equipped.map(x => x.type)).size !== data.equipped.length) throw new Error('generic')
  return data as unknown as CosmeticLoadout
}
/** Authenticated UID assertion, never a nickname binding or a client-selected owner.
 * No direct tables, ownership grants, texture upload or automatic mutation retry. */
export function createSupabaseCosmetics(sb: SupabaseClient): CosmeticsBackend {
  const call = async (ownerId: string, action: 'overview' | 'equip' | 'unequip', type: CosmeticType | null = null, item: string | null = null, revision: number | null = null) => {
    const { data, error } = await sb.rpc('site_cosmetics', {
      p_action: action, p_expected_uid: ownerId, p_type: type, p_item_id: item, p_revision: revision,
    })
    if (error) throw new Error(error.code === 'PGRST202' || error.code === '42883' ? 'backend_pending' : 'generic')
    if (record(data) && data.error) throw new Error(EQUIP_ERRORS.includes(data.error as EquipError) ? String(data.error) : 'generic')
    return parseLoadout(data)
  }
  return {
    cosmeticsOverview: ownerId => call(ownerId, 'overview'),
    equipCosmetic: (ownerId, type, item, revision) => call(ownerId, item === null ? 'unequip' : 'equip', type, item, revision),
  }
}
