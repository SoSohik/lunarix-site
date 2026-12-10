import { useEffect, useRef, useState } from 'react'
import { CLIENT_COSMETICS } from '../data/clientCosmetics'
import { useI18n } from '../i18n/context'
import { CLIENT_COSMETICS_COPY } from '../i18n/clientCosmetics'
import { clientAssetUrl, parseClientGeometry, type ClientCosmetic } from '../lib/clientCosmetics'
import type { CosmeticType } from '../lib/cosmetics'
import { ACCOUNT_COSMETICS_COPY } from '../i18n/cosmeticsAccount'
import type { LoadoutState } from '../lib/useLoadout'

/** The game's own cosmetics; the signed-in account can wear any of them. */
export function ClientCosmetics({ type, loadout }: { type: CosmeticType; loadout?: LoadoutState }) {
  const { lang } = useI18n(), c = CLIENT_COSMETICS_COPY[lang]
  const items = CLIENT_COSMETICS.filter(item => item.type === type)
  const [selected, setSelected] = useState<number | null>(null)
  const item = items.find(item => item.index === selected) ?? items[0]
  return <div className="client-cosmetics">
    <p className="lead">{c.lead}</p>
    <p className="small muted">{c.excluded}</p>
    {!item ? <p className="cos-availability" role="status">{c.empty}</p> : <>
      <label className="client-cosmetics__select">{c.choose}
        <select value={item.index} onChange={e => setSelected(Number(e.target.value))}>
          {items.map(item => <option key={item.index} value={item.index}>{loadout?.worn(item.type) === item.index ? '✓ ' : ''}{item.name.replaceAll('_', ' ')} · #{item.index}</option>)}
        </select>
      </label>
      {loadout && <EquipBar item={item} loadout={loadout} />}
      <ItemViewer key={item.index} item={item} />
    </>}
  </div>
}
function EquipBar({ item, loadout }: { item: ClientCosmetic; loadout: LoadoutState }) {
  const { lang } = useI18n(), c = ACCOUNT_COSMETICS_COPY[lang]
  if (!loadout.signedIn) return <p className="small muted">{c.loginToEquip}</p>
  const worn = loadout.worn(item.type) === item.index
  return <div className="client-cosmetics__equip">
    {worn && <span className="chip chip--lime">{c.equipped}</span>}
    <button type="button" className={`btn btn--small${worn ? ' btn--ghost' : ''}`} disabled={loadout.busy || !loadout.data}
      aria-label={`${worn ? c.unequip : c.equip}: ${item.name}`}
      onClick={() => loadout.equip(item.type, worn ? null : item.index)}>{worn ? c.unequip : c.equip}</button>
    {loadout.error && <span className="msg msg--err small" role="alert">{c[loadout.error]}</span>}
  </div>
}
function ItemViewer({ item }: { item: ClientCosmetic }) {
  const { lang } = useI18n(), c = CLIENT_COSMETICS_COPY[lang]
  const host = useRef<HTMLDivElement>(null)
  const renderYaw = useRef<((yaw: number) => void) | null>(null)
  const [yaw, setYaw] = useState(-25)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let gone = false, failed = false
    const cleanups: (() => void)[] = []
    function dispose() { for (const cleanup of cleanups.splice(0).reverse()) cleanup() }
    function fail() {
      if (gone || failed) return
      failed = true; controller.abort(); clearTimeout(timer); dispose(); setStatus('error')
    }
    const controller = new AbortController()
    const timer = setTimeout(fail, 12000)
    async function start() {
      const T = await import('three')
      if (gone || failed) return
      const element = host.current
      if (!element) return
      const response = await fetch(clientAssetUrl(item.index, 'json'), { signal: controller.signal })
      if (!response.ok) throw new Error('geometry')
      const data = parseClientGeometry(await response.json())
      if (gone || failed) return
      const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' })
      cleanups.push(() => { renderer.dispose(); renderer.forceContextLoss(); renderer.domElement.remove() })
      renderer.domElement.addEventListener('webglcontextlost', fail)
      cleanups.push(() => renderer.domElement.removeEventListener('webglcontextlost', fail))
      renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
      renderer.domElement.setAttribute('aria-hidden', 'true')
      element.append(renderer.domElement)
      const scene = new T.Scene()
      const camera = new T.PerspectiveCamera(35, 1, .001, 10000)
      const geometry = new T.BufferGeometry()
      cleanups.push(() => geometry.dispose())
      geometry.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3))
      geometry.setAttribute('uv', new T.Float32BufferAttribute(data.uv, 2))
      geometry.setIndex(data.indices)
      geometry.computeBoundingBox(); geometry.computeBoundingSphere()
      const center = geometry.boundingBox!.getCenter(new T.Vector3())
      const radius = Math.max(geometry.boundingSphere!.radius, .01)
      const texture = new T.TextureLoader().load(clientAssetUrl(item.index, 'png'), () => {
        clearTimeout(timer)
        if (gone || failed) { texture.dispose(); return }
        setStatus('ready'); draw()
      }, undefined, fail)
      cleanups.push(() => texture.dispose())
      texture.colorSpace = T.SRGBColorSpace
      texture.magFilter = T.NearestFilter; texture.minFilter = T.NearestFilter
      const material = new T.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: .01, side: T.DoubleSide })
      cleanups.push(() => material.dispose())
      const mesh = new T.Mesh(geometry, material)
      mesh.position.copy(center).multiplyScalar(-1)
      const group = new T.Group(); group.add(mesh); scene.add(group)
      group.rotation.y = -25 * Math.PI / 180
      function draw() {
        if (gone || failed) return
        const width = element!.clientWidth, height = element!.clientHeight
        if (!width || !height) return
        renderer.setSize(width, height, false)
        camera.aspect = width / height
        camera.position.set(0, radius * .1, radius / Math.sin(35 * Math.PI / 360) * 1.15 / Math.min(camera.aspect, 1))
        camera.lookAt(0, 0, 0); camera.updateProjectionMatrix()
        renderer.render(scene, camera)
      }
      renderYaw.current = angle => { group.rotation.y = angle * Math.PI / 180; draw() }
      const observer = new ResizeObserver(draw); observer.observe(element); draw()
      cleanups.push(() => observer.disconnect())
    }
    start().catch(fail)
    return () => { gone = true; controller.abort(); clearTimeout(timer); renderYaw.current = null; dispose() }
  }, [item])
  function rotate(value: number) { setYaw(value); renderYaw.current?.(value) }
  return <div className="client-viewer">
    <div className="client-viewer__stage" ref={host} role="img" aria-label={`${c.preview}: ${item.name}`} data-status={status} />
    <div className="client-viewer__controls">
      <h3 className="h3">{item.name.replaceAll('_', ' ')}</h3>
      <p className="small muted">{c.static}</p>
      <p role="status" className={status === 'error' ? 'msg msg--err' : 'small muted'}>{c[status]}</p>
      {status === 'error' && <img className="client-viewer__fallback" src={clientAssetUrl(item.index, 'png')} alt={item.name} />}
      <label>{c.rotate}<output>{yaw}°</output><input aria-label={c.rotate} type="range" min="-180" max="180" value={yaw} disabled={status !== 'ready'} onChange={e => rotate(Number(e.target.value))} /></label>
      <button className="btn btn--ghost btn--small" disabled={status !== 'ready'} onClick={() => rotate(-25)}>{c.reset}</button>
    </div>
  </div>
}
