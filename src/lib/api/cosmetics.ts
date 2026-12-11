import type { SupabaseClient } from '@supabase/supabase-js'
import { CLIENT_COSMETICS } from '../../data/clientCosmetics'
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
  /** Replace the whole outfit in one save (what the wardrobe's "wear this look" does). */
  saveLoadout(ownerId: string, worn: GameLoadout, revision: number): Promise<CosmeticLoadout>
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
    // The RPC contract is per slot: apply only the slots that change, chaining revisions.
    async saveLoadout(ownerId, worn, revision) {
      let current = await call(ownerId, 'overview')
      if (current.revision !== revision) throw new Error('stale_revision')
      for (const type of COSMETIC_TYPES) {
        const now = current.equipped.find(e => e.type === type)?.item_id ?? null
        const next = worn[type] === undefined ? null : clientItemId(worn[type]!)
        if (now !== next) current = await call(ownerId, next === null ? 'unequip' : 'equip', type, next, current.revision)
      }
      return current
    },
  }
}

/** The game's cosmetics.json shape: worn client index per type, e.g. {"CAPE":3,"HAT":12}. */
export type GameLoadout = Partial<Record<CosmeticType, number>>
export const LOADOUT_NAME = 'cosmetic_loadout'
export const loadoutRowId = (username: string) => `COSMETICS_${username.toUpperCase()}`
export const clientItemId = (index: number) => `client-${index}`
export function gameLoadout(value: unknown): GameLoadout {
  const out: GameLoadout = {}
  if (!record(value)) return out
  for (const type of COSMETIC_TYPES) {
    const index = value[type]
    // The game also has items the site catalog does not preview; keep them worn untouched.
    if (Number.isInteger(index) && Number(index) >= 0 && Number(index) < 256
      && !CLIENT_COSMETICS.some(c => c.index === index && c.type !== type)
      && !Object.values(out).includes(index as number)) out[type] = index as number
  }
  return out
}
/**
 * A requested outfit, checked slot by slot: a catalog item of that slot, or whatever the game
 * already wears there (items the site cannot preview stay untouched). Throws invalid_selection.
 */
export function checkOutfit(worn: GameLoadout, current: GameLoadout): GameLoadout {
  const out: GameLoadout = {}
  for (const type of COSMETIC_TYPES) {
    const index = worn[type]
    if (index === undefined) continue
    if (index !== current[type] && !CLIENT_COSMETICS.some(c => c.index === index && c.type === type)) throw new Error('invalid_selection')
    out[type] = index
  }
  return out
}
/** Every client cosmetic is free in the game, so the account may wear any of them. */
export function toLoadout(worn: GameLoadout, revision: number): CosmeticLoadout {
  const owned = CLIENT_COSMETICS.map(c => ({ id: clientItemId(c.index), type: c.type, name: c.name.replaceAll('_', ' '), client_index: c.index, catalog_version: 'client' }))
  for (const type of COSMETIC_TYPES) {
    const index = worn[type]
    if (index !== undefined && !owned.some(o => o.client_index === index)) owned.push({ id: clientItemId(index), type, name: `#${index}`, client_index: index, catalog_version: 'client' })
  }
  const equipped = COSMETIC_TYPES.filter(t => worn[t] !== undefined).map(t => ({ type: t, item_id: clientItemId(worn[t]!) }))
  return parseLoadout({ contract_version: 1, revision, owned, equipped })
}
/**
 * Shared with the launcher: one cloud_configs row per player,
 * id COSMETICS_<UPPER(username)>, name cosmetic_loadout, content = cosmetics.json + updated_at.
 * The launcher writes it into the game's cosmetics.json before launch. Until a loadout is
 * saved, the game's own last broadcast (player_status) shows what the player wears now.
 */
export function createLauncherCosmetics(db: SupabaseClient, me: () => Promise<string>): CosmeticsBackend {
  const actor = async () => {
    const name = (await me()).trim()
    if (!/^[A-Za-z0-9_]{2,32}$/.test(name)) throw new Error('invalid_selection')
    return name
  }
  const read = async (name: string) => {
    const { data, error } = await db.from('cloud_configs').select('id,content')
      .in('id', [loadoutRowId(name), `STATUS_${name.toUpperCase()}`])
    if (error || !Array.isArray(data)) throw new Error('generic')
    const saved = data.find(r => r.id === loadoutRowId(name))
    if (saved && record(saved.content)) {
      const revision = Number(saved.content.updated_at)
      return { worn: gameLoadout(saved.content), revision: Number.isSafeInteger(revision) && revision > 0 ? revision : 1 }
    }
    const status = data.find(r => r.id !== loadoutRowId(name))
    return { worn: gameLoadout(record(status?.content) ? status.content.cosmetics : null), revision: 0 }
  }
  const write = async (name: string, worn: GameLoadout, current: { revision: number }) => {
    const next = Math.max(Math.floor(Date.now() / 1000), current.revision + 1)
    const { error } = await db.from('cloud_configs').upsert({
      id: loadoutRowId(name), name: LOADOUT_NAME, author: name, description: LOADOUT_NAME, downloads: 0,
      content: { ...worn, updated_at: next },
    }, { onConflict: 'id' })
    if (error) throw new Error('generic')
    return toLoadout(worn, next)
  }
  return {
    async cosmeticsOverview() {
      const { worn, revision } = await read(await actor())
      return toLoadout(worn, revision)
    },
    async equipCosmetic(_ownerId, type, itemId, revision) {
      const name = await actor()
      const current = await read(name)
      if (current.revision !== revision) throw new Error('stale_revision')
      const worn = { ...current.worn }
      if (itemId === null) delete worn[type]
      else {
        const item = CLIENT_COSMETICS.find(c => clientItemId(c.index) === itemId)
        if (!item || item.type !== type) throw new Error('invalid_selection')
        worn[type] = item.index
      }
      return write(name, worn, current)
    },
    async saveLoadout(_ownerId, worn, revision) {
      const name = await actor()
      const current = await read(name)
      if (current.revision !== revision) throw new Error('stale_revision')
      return write(name, checkOutfit(worn, current.worn), current)
    },
  }
}
