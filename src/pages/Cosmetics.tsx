import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { CosmeticMannequin } from '../components/CosmeticMannequin'
import { useI18n } from '../i18n/context'
import { COSMETICS_COPY } from '../i18n/cosmetics'
import { COSMETIC_TYPES, loadTexture, sampleTexture, type CosmeticType, type TextureKind } from '../lib/cosmetics'
import '../styles/cosmetics.css'

export function Cosmetics() {
  const { lang } = useI18n()
  const c = COSMETICS_COPY[lang]
  const [samples] = useState(() => ({ skin: sampleTexture('skin'), orbit: sampleTexture('cape'), pulse: sampleTexture('cape', 'pulse') }))
  const [skin, setSkin] = useState<string | null>(null)
  const [cape, setCape] = useState<string | null>(null)
  const [selection, setSelection] = useState('orbit')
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
    generation.current++; setSkin(null); setCape(null); setSelection('orbit')
    setYaw(155); setZoom(1.4); setSlim(false); setStatus('ready'); clearInputs()
  }
  function choose(value: string) {
    generation.current++; setSelection(value); setCape(null); setYaw(155); setStatus('ready'); clearInputs()
  }
  async function upload(event: ChangeEvent<HTMLInputElement>, kind: TextureKind) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const id = ++generation.current
    // Clear previous custom output immediately: a failed/new load never masquerades as current.
    if (kind === 'skin') setSkin(null)
    else { setCape(null); setSelection('none') }
    setStatus('loading')
    let timer: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await Promise.race([
        loadTexture(file, kind),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 10000) }),
      ])
      if (generation.current !== id) return
      if (kind === 'skin') setSkin(result)
      else { setCape(result); setSelection('custom'); setYaw(155) }
      setStatus('ready')
    } catch {
      if (generation.current === id) setStatus('error')
    } finally { clearTimeout(timer) }
  }
  const activeCape = selection === 'custom' ? cape : selection === 'orbit' ? samples.orbit : selection === 'pulse' ? samples.pulse : null
  return <div className="cosmetics">
    <header className="cos-heading">
      <p className="chip chip--soft">{c.kicker}</p>
      <h1>{c.title}</h1>
      <p className="lead">{c.intro}</p>
    </header>
    <div className="cos-workbench">
      <section className="cos-stage-panel" aria-label={c.preview}>
        <div className="cos-stage-top"><span className="chip chip--lime">{c.local}</span><span className="small muted">{skin ? c.uploaded : c.sample}</span></div>
        <div className="cos-stage" data-testid="turntable"
          onPointerDown={e => { if (!e.isPrimary || e.button !== 0) return; drag.current = { x: e.clientX, yaw }; e.currentTarget.setPointerCapture(e.pointerId) }}
          onPointerMove={e => { if (drag.current) setYaw(Math.max(-180, Math.min(180, drag.current.yaw + (e.clientX - drag.current.x) * .8))) }}
          onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }} onLostPointerCapture={() => { drag.current = null }}>
          <div className="cos-orbit" />
          <CosmeticMannequin skin={skin ?? samples.skin} cape={activeCape} slim={slim} yaw={yaw} zoom={zoom} />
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
          <div className="cos-swatches" role="group" aria-label={c.samples}>
            {(['orbit', 'pulse', 'none'] as const).map(value => <button key={value} className="cos-swatch" aria-pressed={selection === value} onClick={() => choose(value)}>
              <span className={`cos-swatch-art cos-swatch-art--${value}`} aria-hidden="true">{value === 'orbit' ? '☾' : value === 'pulse' ? 'ϟ' : '—'}</span>
              {c[value]}
            </button>)}
          </div>
          <p className="small muted">{selection === 'custom' ? c.uploaded : c.capeInfo}</p>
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
    <section className="cos-types">
      <h2 className="h2">{c.supported}</h2><p className="lead">{c.supportedLead}</p>
      <div className="cos-type-buttons" role="group" aria-label={c.supported}>
        {COSMETIC_TYPES.map(value => <button key={value} className="btn btn--ghost" aria-pressed={type === value} onClick={() => setType(value)}>{c[value]}</button>)}
      </div>
      <div className="cos-availability">
        <span className="cos-type-index" aria-hidden="true">0{COSMETIC_TYPES.indexOf(type) + 1}</span>
        <div><h3 className="h3">{c[type]}</h3><p>{type === 'CAPE' ? c.capeInfo : c.unavailable}</p>{type !== 'CAPE' && <p className="muted">{c.geometry}</p>}</div>
      </div>
    </section>
    <section className="cos-inventory"><h2 className="h3">{c.inventory}</h2><p className="muted">{c.inventoryInfo}</p></section>
  </div>
}
