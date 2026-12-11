import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/context'
import { backend } from './api'
import { clientItemId, equipError, type CosmeticLoadout, type EquipError, type GameLoadout } from './api/cosmetics'
import { COSMETIC_TYPES, type CosmeticType } from './cosmetics'

export interface LoadoutState {
  signedIn: boolean
  ready: boolean
  data: CosmeticLoadout | null
  error: EquipError | null
  busy: boolean
  saved: boolean
  refresh(): void
  /** Wear the client cosmetic with this index, or take off whatever is worn of `type` (index null). */
  equip(type: CosmeticType, index: number | null): void
  /** Save a whole outfit at once (slot → client index; a missing slot is taken off). */
  saveOutfit(outfit: GameLoadout): void
  worn(type: CosmeticType): number | null
  /** Everything worn now, slot → client index. */
  outfit: GameLoadout
}

/** One account loadout shared by the catalog viewer and the account panel. */
export function useLoadout(): LoadoutState {
  const { user, ready } = useAuth()
  const owner = user?.id ?? null
  // Tagged with the account it belongs to, so a different sign-in never shows the old loadout.
  const [view, setView] = useState<{ who: string | null; data: CosmeticLoadout | null; error: EquipError | null; saved: boolean }>({ who: null, data: null, error: null, saved: false })
  const [busy, setBusy] = useState(false)
  const mine = view.who === owner
  const data = mine ? view.data : null, error = mine ? view.error : null, saved = mine && view.saved
  const lock = useRef<string | null>(null)
  const current = useRef<string | null>(owner)
  const run = useCallback(async (op: () => Promise<CosmeticLoadout>, save: boolean) => {
    const who = current.current
    if (!who || lock.current === who) return
    lock.current = who; setBusy(true)
    setView((v) => ({ who, data: v.who === who ? v.data : null, error: null, saved: false }))
    try {
      const next = await op()
      if (current.current === who) setView({ who, data: next, error: null, saved: save })
    } catch (e) {
      if (current.current !== who) return
      const code = equipError(e)
      setView((v) => ({ who, data: v.who === who ? v.data : null, error: code, saved: false }))
      // After a conflict, show the server's state rather than a stale one.
      if (code === 'stale_revision') backend.cosmeticsOverview(who).then((d) => { if (current.current === who) setView((v) => ({ ...v, who, data: d })) }).catch(() => {})
    } finally { if (lock.current === who) lock.current = null; if (current.current === who) setBusy(false) }
  }, [])
  useEffect(() => {
    current.current = owner
    if (owner) void run(() => backend.cosmeticsOverview(owner), false)
  }, [owner, run])
  const refresh = useCallback(() => { if (owner) void run(() => backend.cosmeticsOverview(owner), false) }, [owner, run])
  const equip = useCallback((type: CosmeticType, index: number | null) => {
    if (!owner || !data) return
    const revision = data.revision
    void run(() => backend.equipCosmetic(owner, type, index === null ? null : clientItemId(index), revision), true)
  }, [owner, data, run])
  const saveOutfit = useCallback((outfit: GameLoadout) => {
    if (!owner || !data) return
    const revision = data.revision
    void run(() => backend.saveLoadout(owner, outfit, revision), true)
  }, [owner, data, run])
  const worn = useCallback((type: CosmeticType) => {
    const id = data?.equipped.find((e) => e.type === type)?.item_id
    return data?.owned.find((o) => o.id === id)?.client_index ?? null
  }, [data])
  const outfit = useMemo(() => {
    const out: GameLoadout = {}
    for (const type of COSMETIC_TYPES) { const index = worn(type); if (index !== null) out[type] = index }
    return out
  }, [worn])
  return { signedIn: !!user, ready, data, error, busy, saved, refresh, equip, saveOutfit, worn, outfit }
}
