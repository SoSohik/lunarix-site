import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { ClientCosmetics } from '../components/ClientCosmetics'
import { CosmeticsAccountPanel } from '../components/CosmeticsAccountPanel'
import { CosmeticMannequin } from '../components/CosmeticMannequin'
import { useI18n } from '../i18n/context'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { COSMETIC_TYPES, loadTexture, mannequinTexture, type CosmeticType, type TextureKind } from '../lib/cosmetics'
import { useLoadout } from '../lib/useLoadout'
import '../styles/cosmetics.css'

export function Cosmetics() {
  const { lang } = useI18n()
  const c = COSMETICS_COPY[lang]
  const loadout = useLoadout()
  const [baseSkin] = useState(mannequinTexture)
  const [skin, setSkin] = useState<string | null>(null)
  const [cape, setCape] = useState<string | null>(null)
  const [type, setType] = useState<CosmeticType>('CAPE')
  const [yaw, setYaw] = useState(155)
  const [zoom, setZoom] = useState(1.4)
  const [slim, setSlim] = useState(false)
  const [status, setStatus] = useState<'ready' | 'loading' | 'error'>('ready')
  const generation = useRef(0)
  const invalidate = useCallback(() => { generation.current++ }, [])
  const drag = useRef<{ x: number; yaw: number } | null>(null)
  const inputs = useRef<(HTMLInputElement | null)[]>([])
  useEffect(() => {
    window.scrollTo(0, 0)
    return invalidate
  }, [invalidate])
  function clearInputs() { inputs.current.forEach(el => { if (el) el.value = '' }) }
  function reset() {
    generation.current++; setSkin(null); setCape(null)
    setYaw(155); setZoom(1.4); setSlim(false); setStatus('ready'); clearInputs()
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, kind: TextureKind) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const id = ++generation.current
    // Clear previous custom output immediately: a failed/new load never masquerades as current.
    if (kind === 'skin') setSkin(null)
    else setCape(null)
    setStatus('loading')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        loadTexture(file, kind),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 10000) }),
      ])
      if (generation.current !== id) return
      if (kind === 'skin') setSkin(result)
      else { setCape(result); setYaw(155) }
      setStatus('ready')
    } catch {
      if (generation.current === id) setStatus('error')
    } finally { clearTimeout(timer) }
  }
  return <div className="cosmetics">
    <header className="cos-heading">
      <p className="chip chip--soft">{c.kicker}</p>
      <h1>{c.title}</h1>
      <p className="lead">{c.intro}</p>
    </header>
    <section className="cos-types">
      <h2 className="h2">{c.supported}</h2><p className="lead">{c.supportedLead}</p>
      <div className="cos-type-buttons" role="group" aria-label={c.supported}>
        {COSMETIC_TYPES.map(value => <button key={value} className="btn btn--ghost" aria-pressed={type === value} onClick={() => setType(value)}>{c[value]}</button>)}
      </div>
      <ClientCosmetics type={type} loadout={loadout} />
    </section>
    <details className="cos-local">
      <summary>{c.local}</summary>
    <div className="cos-workbench">
      <section className="cos-stage-panel" aria-label={c.preview}>
        <div className="cos-stage-top"><span className="chip chip--lime">{c.local}</span><span className="small muted">{skin ? c.uploaded : c.baseSkin}</span></div>
        <div className="cos-stage" data-testid="turntable"
          onPointerDown={e => { if (!e.isPrimary || e.button !== 0) return; drag.current = { x: e.clientX, yaw }; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (drag.current) setYaw(Math.max(-180, Math.min(180, drag.current.yaw + (e.clientX - drag.current.x) * .8))) }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}>
          <div className="cos-orbit" />
          <CosmeticMannequin skin={skin ?? baseSkin} cape={cape} slim={slim} yaw={yaw} zoom={zoom} />
        </div>
        <p className="cos-hint small muted">{c.hint}</p>
        <div className="cos-sliders">
          <label>{c.rotate}<output>{Math.round(yaw)}°</output><input aria-label={c.rotate} type="range" min="-180" max="180" value={yaw} onChange={e => setYaw(Number(e.target.value))} /></label>
          <label>{c.zoom}<output>{zoom.toFixed(1)}×</output><input aria-label={c.zoom} type="range" min="1" max="1.8" step=".1" value={zoom} onChange={e => setZoom(Number(e.target.value))} /></label>
        </div>
        <div className="cos-actions">
          <button className="btn btn--ghost btn--small" onClick={() => setYaw(0)}>{c.front}</button>
          <button className="btn btn--ghost btn--small" onClick={() => setYaw(180)}>{c.back}</button>
          <button className="btn btn--quiet btn--small" onClick={reset}>{c.reset}</button>
        </div>
      </section>
      <aside className="cos-controls">
        <section className="cos-control-group">
          <h2 className="h3">{c.cape}</h2>
          <p className="small muted">{cape ? c.uploaded : c.capeInfo}</p>
          <button className="btn btn--ghost btn--small" disabled={!cape} onClick={() => { generation.current++; setCape(null); setStatus('ready') }}>{c.none}</button>
          <label className="cos-upload btn btn--ghost">{c.choose}<input ref={el => { inputs.current[0] = el }} aria-label={`${c.cape}: ${c.choose}`} type="file" accept="image/png" onChange={e => { void upload(e, 'cape') }} /></label>
          <p className="small muted">{c.capeSpec}</p>
        </section>
        <section className="cos-control-group">
          <h2 className="h3">{c.skin}</h2>
          <label className="cos-upload btn btn--ghost">{c.choose}<input ref={el => { inputs.current[1] = el }} aria-label={`${c.skin}: ${c.choose}`} type="file" accept="image/png" onChange={e => { void upload(e, 'skin') }} /></label>
          <p className="small muted">{c.skinSpec}</p>
          <div className="cos-arm-model" role="group" aria-label={c.format}>
            <button className="btn btn--small btn--ghost" aria-pressed={!slim} onClick={() => setSlim(false)}>{c.classic}</button>
            <button className="btn btn--small btn--ghost" aria-pressed={slim} onClick={() => setSlim(true)}>{c.slim}</button>
          </div>
        </section>
        <p className={`cos-status cos-status--${status}`} role="status" aria-live="polite">{c[status]}</p>
        <p className="small muted">{c.privacy}</p>
      </aside>
    </div>
    <p className="cos-limit small muted">{c.limits}</p>
    </details>
    <CosmeticsAccountPanel loadout={loadout} />
  </div>
}
