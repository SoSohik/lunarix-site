import { useEffect, useMemo, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { CosmeticThumb } from '../components/CosmeticThumb'
import { PlayerStageView } from '../components/PlayerStageView'
import { CLIENT_COSMETICS } from '../data/clientCosmetics'
import { useI18n } from '../i18n/context'
import { ACCOUNT_COSMETICS_COPY } from '../i18n/cosmeticsAccount'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { WARDROBE_COPY } from '../i18n/wardrobe'
import { backend } from '../lib/api'
import type { GameLoadout } from '../lib/api/cosmetics'
import { COSMETIC_TYPES, loadTexture, mannequinTexture, type CosmeticType } from '../lib/cosmetics'
import { useLoadout } from '../lib/useLoadout'
import '../styles/cosmetics.css'

const SKIN_KEY = 'lunarix.wardrobe.skin'
const itemName = (index: number) => CLIENT_COSMETICS.find(c => c.index === index)?.name.replaceAll('_', ' ')
const sameOutfit = (a: GameLoadout, b: GameLoadout) => COSMETIC_TYPES.every(t => a[t] === b[t])

function storedSkin(): { url: string; slim: boolean } | null {
  try {
    const raw = JSON.parse(localStorage.getItem(SKIN_KEY) ?? 'null') as { url?: unknown; slim?: unknown } | null
    return raw && typeof raw.url === 'string' && raw.url.startsWith('data:image/png;base64,') ? { url: raw.url, slim: raw.slim === true } : null
  } catch { return null }
}

export function Cosmetics() {
  const { lang } = useI18n()
  const c = COSMETICS_COPY[lang], w = WARDROBE_COPY[lang], a = ACCOUNT_COSMETICS_COPY[lang]
  const loadout = useLoadout()
  const [baseSkin] = useState(mannequinTexture)
  const [custom, setCustom] = useState(storedSkin)
  const [slim, setSlim] = useState(custom?.slim ?? false)
  const [skinError, setSkinError] = useState(false)
  const [type, setType] = useState<CosmeticType>('CAPE')
  const [mode, setMode] = useState<'try' | 'me'>('try')
  const [yaw, setYaw] = useState(155)
  // A try-on belongs to the account state it started from: a save or a change made in the game
  // moves the revision, and the wardrobe then shows the real outfit again.
  const base = loadout.data?.revision ?? -1
  const [draft, setDraft] = useState<{ outfit: GameLoadout; base: number } | null>(null)
  const tried = draft && draft.base === base ? draft.outfit : null
  const setTried = (next: GameLoadout | null) => setDraft(next && { outfit: next, base })
  const outfit = tried ?? loadout.outfit
  const shown = mode === 'me' ? loadout.outfit : outfit
  const changed = !sameOutfit(outfit, loadout.outfit)

  useEffect(() => { window.scrollTo(0, 0) }, [])
  // What the game changes shows up here: re-read the shared row while the tab is visible.
  const { refresh, busy } = loadout
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === 'visible' && !busy) refresh() }, 30_000)
    return () => clearInterval(id)
  }, [refresh, busy])

  const counts = useMemo(() => Object.fromEntries(COSMETIC_TYPES.map(t => [t, CLIENT_COSMETICS.filter(x => x.type === t).length])) as Record<CosmeticType, number>, [])
  const items = CLIENT_COSMETICS.filter(x => x.type === type)

  function toggle(index: number, slot: CosmeticType) {
    setMode('try')
    const next = { ...outfit }
    if (next[slot] === index) delete next[slot]
    else next[slot] = index
    setTried(next)
  }
  function takeOff(slot: CosmeticType) { const next = { ...outfit }; delete next[slot]; setMode('try'); setTried(next) }
  async function uploadSkin(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const url = await loadTexture(file, 'skin')
      setCustom({ url, slim }); setSkinError(false)
      try { localStorage.setItem(SKIN_KEY, JSON.stringify({ url, slim })) } catch { /* private mode: keep for this visit */ }
    } catch { setSkinError(true) }
  }
  function chooseSlim(value: boolean) {
    setSlim(value)
    if (custom) try { localStorage.setItem(SKIN_KEY, JSON.stringify({ url: custom.url, slim: value })) } catch { /* ignore */ }
  }
  function resetSkin() { setCustom(null); setSkinError(false); try { localStorage.removeItem(SKIN_KEY) } catch { /* ignore */ } }

  const slots = COSMETIC_TYPES.filter(t => shown[t] !== undefined)
  return <div className="cosmetics">
    <header className="cos-heading">
      <p className="chip chip--soft">{c.kicker}</p>
      <h1>{c.title}</h1>
      <p className="lead">{c.intro}</p>
    </header>

    <div className="wardrobe">
      <section className="wardrobe__stage" aria-label={c.preview}>
        <div className="friends__tabs wardrobe__modes" role="group">
          <button type="button" className="btn btn--small btn--quiet" aria-pressed={mode === 'try'} onClick={() => setMode('try')}>{w.tryOn}</button>
          <button type="button" className="btn btn--small btn--quiet" aria-pressed={mode === 'me'} onClick={() => setMode('me')}>{w.onMe}</button>
        </div>
        <PlayerStageView skin={custom?.url ?? baseSkin} slim={slim}
          worn={COSMETIC_TYPES.flatMap(t => shown[t] === undefined ? [] : [shown[t]!])}
          yaw={yaw} onYaw={setYaw} label={w.stage} loadingText={w.stageLoading} errorText={w.stageError} />
        <p className="small muted wardrobe__hint">{w.hint}</p>
        <div className="wardrobe__turn">
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setYaw(0)}>{w.front}</button>
          <input aria-label={w.rotate} type="range" min="-180" max="180" value={Math.round(yaw)} onChange={e => setYaw(Number(e.target.value))} />
          <button type="button" className="btn btn--ghost btn--small" onClick={() => setYaw(180)}>{w.back}</button>
        </div>

        <h2 className="h3 wardrobe__label">{mode === 'me' ? w.wornNow : w.tried}</h2>
        {slots.length === 0 ? <p className="small muted">{mode === 'me' ? a.nothing : w.nothingTried}</p>
          : <ul className="wardrobe__worn">{slots.map(slot => {
            const index = shown[slot]!, name = itemName(index)
            return <li key={slot}>
              <CosmeticThumb index={index} />
              <span><span className="small muted">{c[slot]}</span><strong>{name ?? `#${index}`}</strong>{!name && <span className="small faint">{w.unknown}</span>}</span>
              {mode === 'try' && <button type="button" className="iconbtn" aria-label={`${w.remove}: ${name ?? `#${index}`}`} onClick={() => takeOff(slot)}>×</button>}
            </li>
          })}</ul>}

        {mode === 'try' && <div className="wardrobe__actions">
          {!loadout.ready ? null : !loadout.signedIn
            ? <><p className="small muted">{w.loginToSave}</p><Link className="btn" to="/auth">{w.login}</Link></>
            : <>
              <button type="button" className="btn" disabled={loadout.busy || !loadout.data || !changed} onClick={() => loadout.saveOutfit(outfit)}>{w.wearAll}</button>
              {changed && <button type="button" className="btn btn--quiet btn--small" disabled={loadout.busy} onClick={() => setTried(null)}>{w.revert}</button>}
              {!changed && slots.length > 0 && <span className="small muted">{w.same}</span>}
            </>}
          {slots.length > 0 && <button type="button" className="btn btn--quiet btn--small" onClick={() => setTried({})}>{w.clear}</button>}
        </div>}
        <div role="status" aria-live="polite">
          {loadout.busy && !loadout.data && <p className="small muted">{a.loading}</p>}
          {loadout.saved && <p className="msg msg--ok">{a.saved}</p>}
          {loadout.error && <p className="msg msg--err" role="alert">{a[loadout.error]}</p>}
          {backend.mock && loadout.signedIn && <p className="small muted">{a.demo}</p>}
        </div>

        <details className="wardrobe__skin">
          <summary>{w.skin}</summary>
          <p className="small muted">{w.skinHint}</p>
          <div className="wardrobe__skinrow">
            <label className="cos-upload btn btn--ghost btn--small">{c.choose}<input aria-label={w.skin} type="file" accept="image/png" onChange={e => { void uploadSkin(e) }} /></label>
            <button type="button" className="btn btn--small btn--quiet" aria-pressed={slim} onClick={() => chooseSlim(!slim)}>{w.slim}</button>
            {custom && <button type="button" className="btn btn--small btn--quiet" onClick={resetSkin}>{w.resetSkin}</button>}
          </div>
          {skinError && <p className="msg msg--err small">{w.skinError}</p>}
        </details>
      </section>

      <section className="wardrobe__catalog" aria-labelledby="wardrobe-catalog">
        <h2 id="wardrobe-catalog" className="h2">{c.supported}</h2>
        <div className="wardrobe__tabs" role="tablist" aria-label={c.supported}>
          {COSMETIC_TYPES.map(t => <button key={t} type="button" role="tab" aria-selected={type === t} className="wardrobe__tab" onClick={() => setType(t)}>
            {c[t]}<span>{counts[t]}</span>
          </button>)}
        </div>
        {items.length === 0 ? <p className="cos-availability" role="status">{w.empty}</p>
          : <ul className="wardrobe__grid" role="tabpanel">{items.map(item => {
            const on = outfit[item.type] === item.index, mine = loadout.outfit[item.type] === item.index
            const name = item.name.replaceAll('_', ' ')
            return <li key={item.index}>
              <button type="button" className="wtile" aria-pressed={on} onClick={() => toggle(item.index, item.type)}>
                <CosmeticThumb index={item.index} />
                <span className="wtile__name">{name}</span>
                <span className="wtile__tags">
                  {mine && <span className="chip chip--lime">{w.worn}</span>}
                  {on && !mine && <span className="chip chip--lilac">{w.tried}</span>}
                </span>
              </button>
            </li>
          })}</ul>}
        <p className="small muted wardrobe__sync">{w.sync}</p>
      </section>
    </div>
  </div>
}
