import type * as THREE from 'three'
import { CLIENT_COSMETICS } from '../data/clientCosmetics'
import { COSMETIC_FIT } from '../data/clientCosmeticFit'
import { clientAssetUrl, parseClientGeometry, type ClientCosmetic, type ClientGeometry } from './clientCosmetics'

type Three = typeof import('three')
let three: Promise<Three> | null = null
/** three.js is loaded only when a 3D view is actually shown. */
export const loadThree = () => (three ??= import('three'))

const geometries = new Map<number, Promise<ClientGeometry>>()
const images = new Map<string, Promise<HTMLImageElement>>()

function loadGeometry(index: number): Promise<ClientGeometry> {
  let job = geometries.get(index)
  if (!job) {
    job = fetch(clientAssetUrl(index, 'json')).then(r => {
      if (!r.ok) throw new Error('geometry')
      return r.json()
    }).then(parseClientGeometry)
    job.catch(() => geometries.delete(index))
    geometries.set(index, job)
  }
  return job
}

function loadImage(url: string): Promise<HTMLImageElement> {
  let job = images.get(url)
  if (!job) {
    job = new Promise((resolve, reject) => {
      const img = new Image()
      img.decoding = 'async'
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('texture'))
      img.src = url
    })
    job.catch(() => images.delete(url))
    images.set(url, job)
  }
  return job
}

function pixelTexture(T: Three, img: HTMLImageElement): THREE.Texture {
  const texture = new T.Texture(img)
  texture.colorSpace = T.SRGBColorSpace
  texture.magFilter = T.NearestFilter
  texture.minFilter = T.NearestFilter
  texture.generateMipmaps = false
  texture.needsUpdate = true
  return texture
}

const catalog = new Map(CLIENT_COSMETICS.map(c => [c.index, c]))
export const cosmeticInfo = (index: number): ClientCosmetic | undefined => catalog.get(index)

/** Same default shape as the client's CapeRenderer.Shape (Cosmetics module sliders at their defaults). */
const CAPE = { width: 0.62, length: 1.15, topY: 0.42, backZ: 0.16, bend: 0.1, wave: 0.055, bottomRatio: 1 }

/** The client's cape: a 6×10 cloth grid in the body's model space (y down, +z = back), whole texture, first frame. */
function capeGeometry(T: Three, frames: number): THREE.BufferGeometry {
  const positions: number[] = [], uv: number[] = [], indices: number[] = []
  for (let row = 0; row <= 10; row++) {
    const t = row / 10
    const half = CAPE.width * 0.5 * (1 + (CAPE.bottomRatio - 1) * t)
    const hem = Math.sin(t * Math.PI) * CAPE.bend
    for (let column = 0; column <= 6; column++) {
      const s = column / 6 * 2 - 1
      positions.push(s * half, CAPE.topY + t * CAPE.length + (1 - Math.abs(s)) * hem,
        CAPE.backZ + (1 - s * s) * CAPE.bend + Math.sin(t * 6 + s * 2) * CAPE.wave * 0.5 * t)
      uv.push(column / 6, 1 - t / Math.max(1, frames))
    }
  }
  for (let row = 0; row < 10; row++) for (let column = 0; column < 6; column++) {
    const a = row * 7 + column, b = a + 1, c = a + 7, d = c + 1
    indices.push(a, b, d, a, d, c)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * One cosmetic as the client renders it, in the attached part's model space (y down, front = -z, blocks):
 * capes use the cloth grid; models get ROLL_180 · translate(x,y,z) · rotateZYX(roll,yaw,pitch) · scale.
 */
async function cosmeticObject(T: Three, index: number, dispose: (() => void)[]): Promise<THREE.Object3D | null> {
  const item = catalog.get(index)
  if (!item) return null
  const [img, data] = await Promise.all([
    loadImage(clientAssetUrl(index, 'png')),
    item.type === 'CAPE' ? Promise.resolve(null) : loadGeometry(index),
  ])
  const texture = pixelTexture(T, img)
  const material = new T.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.05, side: T.DoubleSide })
  let geometry: THREE.BufferGeometry
  if (!data) geometry = capeGeometry(T, item.frames)
  else {
    geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(data.positions, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(data.uv, 2))
    geometry.setIndex(data.indices)
    geometry.computeVertexNormals()
  }
  dispose.push(() => { geometry.dispose(); material.dispose(); texture.dispose() })
  const mesh = new T.Mesh(geometry, material)
  if (item.type === 'CAPE') return mesh
  const fit = COSMETIC_FIT[index] ?? { pos: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, scale: 1 }
  const roll = new T.Group(); roll.rotation.z = Math.PI
  const placed = new T.Group()
  placed.position.set(fit.x, fit.y, fit.z)
  placed.rotation.set(fit.pitch * Math.PI / 180, fit.yaw * Math.PI / 180, fit.roll * Math.PI / 180, 'ZYX')
  placed.scale.setScalar(fit.scale)
  placed.add(mesh); roll.add(placed)
  return roll
}

type Rect = [number, number, number, number]
/** Box UV in skin pixels for BoxGeometry face order +x, -x, +y, -y, +z (front), -z (back). */
function skinBox(T: Three, u: number, v: number, w: number, h: number, d: number, inflate: number, material: THREE.Material) {
  const geometry = new T.BoxGeometry((w + inflate * 2) / 16, (h + inflate * 2) / 16, (d + inflate * 2) / 16)
  const faces: Rect[] = [
    [u + d + w, v + d, d, h], // +x: player's left side
    [u, v + d, d, h],         // -x: player's right side
    [u + d, v, w, d],         // top
    [u + d + w, v, w, d],     // bottom
    [u + d, v + d, w, h],     // front
    [u + 2 * d + w, v + d, w, h], // back
  ]
  const attr = geometry.getAttribute('uv') as THREE.BufferAttribute
  faces.forEach(([x, y, fw, fh], face) => {
    const L = x / 64, R = (x + fw) / 64, top = 1 - y / 64, bottom = 1 - (y + fh) / 64
    const corners = [[L, top], [R, top], [L, bottom], [R, bottom]]
    corners.forEach(([a, b], i) => attr.setXY(face * 4 + i, a, b))
  })
  attr.needsUpdate = true
  return new T.Mesh(geometry, material)
}

export interface StageView { yaw: number; pitch: number; zoom: number }

/** A player with its worn cosmetics, rendered on demand (no animation loop). */
export class PlayerStage {
  private readonly renderer: THREE.WebGLRenderer
  private readonly scene: THREE.Scene
  private readonly camera: THREE.PerspectiveCamera
  private readonly root: THREE.Group
  private readonly body: THREE.Group
  private readonly attach: THREE.Group
  private skinDispose: (() => void)[] = []
  private wornDispose: (() => void)[] = []
  private wornToken = 0
  private skinToken = 0
  private view: StageView = { yaw: 155, pitch: -8, zoom: 1 }
  private readonly observer: ResizeObserver
  private gone = false
  private readonly T: Three
  private readonly host: HTMLElement
  private readonly onLost: () => void

  constructor(T: Three, host: HTMLElement, onLost: () => void) {
    this.T = T; this.host = host; this.onLost = onLost
    this.renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: false })
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.renderer.domElement.setAttribute('aria-hidden', 'true')
    this.renderer.domElement.addEventListener('webglcontextlost', this.onLost)
    host.append(this.renderer.domElement)
    this.scene = new T.Scene()
    this.scene.add(new T.AmbientLight(0xffffff, 2.1))
    const sun = new T.DirectionalLight(0xffffff, 1.1); sun.position.set(0.6, 1, 1.2); this.scene.add(sun)
    const back = new T.DirectionalLight(0xbcd4ff, 0.5); back.position.set(-0.8, 0.4, -1); this.scene.add(back)
    this.camera = new T.PerspectiveCamera(30, 1, 0.05, 100)
    this.root = new T.Group(); this.scene.add(this.root)
    this.body = new T.Group(); this.root.add(this.body)
    // Model space of the client's head/body parts: neck pivot 1.5 blocks up, y down, front = -z.
    this.attach = new T.Group(); this.attach.position.y = 1.5; this.attach.scale.set(1, -1, -1); this.root.add(this.attach)
    this.observer = new ResizeObserver(() => this.render()); this.observer.observe(host)
  }

  async setSkin(url: string, slim: boolean): Promise<void> {
    const T = this.T, token = ++this.skinToken
    const img = await loadImage(url)
    if (this.gone || token !== this.skinToken) return
    for (const fn of this.skinDispose.splice(0)) fn()
    this.body.clear()
    const texture = pixelTexture(T, img)
    const base = new T.MeshLambertMaterial({ map: texture })
    const layer = new T.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.5 })
    const meshes: THREE.Mesh[] = []
    const part = (x: number, y: number, mesh: THREE.Mesh, z = 0) => { mesh.position.set(x / 16, y / 16, z / 16); meshes.push(mesh); this.body.add(mesh) }
    const arm = slim ? 3 : 4, armX = slim ? 5.5 : 6
    part(0, 28, skinBox(T, 0, 0, 8, 8, 8, 0, base)); part(0, 28, skinBox(T, 32, 0, 8, 8, 8, 0.5, layer))
    part(0, 18, skinBox(T, 16, 16, 8, 12, 4, 0, base)); part(0, 18, skinBox(T, 16, 32, 8, 12, 4, 0.25, layer))
    part(-armX, 18, skinBox(T, 40, 16, arm, 12, 4, 0, base)); part(-armX, 18, skinBox(T, 40, 32, arm, 12, 4, 0.25, layer))
    part(armX, 18, skinBox(T, 32, 48, arm, 12, 4, 0, base)); part(armX, 18, skinBox(T, 48, 48, arm, 12, 4, 0.25, layer))
    part(-1.9, 6, skinBox(T, 0, 16, 4, 12, 4, 0, base)); part(-1.9, 6, skinBox(T, 0, 32, 4, 12, 4, 0.25, layer))
    part(1.9, 6, skinBox(T, 16, 48, 4, 12, 4, 0, base)); part(1.9, 6, skinBox(T, 0, 48, 4, 12, 4, 0.25, layer))
    this.skinDispose.push(() => { meshes.forEach(m => m.geometry.dispose()); base.dispose(); layer.dispose(); texture.dispose() })
    this.render()
  }

  /** Replace everything worn. Resolves once the new set is on screen; later calls win. */
  async setWorn(indices: number[]): Promise<void> {
    const T = this.T, token = ++this.wornToken
    const dispose: (() => void)[] = []
    const objects = (await Promise.all(indices.map(i => cosmeticObject(T, i, dispose).catch(() => null)))).filter((o): o is THREE.Object3D => !!o)
    if (this.gone || token !== this.wornToken) { dispose.forEach(fn => fn()); return }
    for (const fn of this.wornDispose.splice(0)) fn()
    this.attach.clear()
    objects.forEach(o => this.attach.add(o))
    this.wornDispose = dispose
    this.render()
  }

  setView(view: Partial<StageView>): void {
    this.view = { ...this.view, ...view }
    this.render()
  }

  render(): void {
    if (this.gone) return
    const width = this.host.clientWidth, height = this.host.clientHeight
    if (!width || !height) return
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    const distance = 6.2 / this.view.zoom / Math.min(1, this.camera.aspect * 1.25)
    const pitch = this.view.pitch * Math.PI / 180
    this.camera.position.set(0, 1.12 + Math.sin(-pitch) * distance, Math.cos(pitch) * distance)
    this.camera.lookAt(0, 1.12, 0)
    this.camera.updateProjectionMatrix()
    this.root.rotation.y = this.view.yaw * Math.PI / 180
    this.renderer.render(this.scene, this.camera)
  }

  dispose(): void {
    this.gone = true
    this.observer.disconnect()
    for (const fn of [...this.skinDispose, ...this.wornDispose]) fn()
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost)
    this.renderer.dispose(); this.renderer.forceContextLoss(); this.renderer.domElement.remove()
  }
}

/** Item-only snapshots for the catalog tiles: one shared offscreen renderer, one image per item. */
const thumbnails = new Map<number, Promise<string>>()
let thumbRenderer: Promise<{ T: Three; renderer: THREE.WebGLRenderer }> | null = null
let thumbQueue: Promise<unknown> = Promise.resolve()

export function cosmeticThumbnail(index: number): Promise<string> {
  let job = thumbnails.get(index)
  if (job) return job
  job = thumbQueue.then(() => snapshot(index))
  thumbQueue = job.catch(() => undefined)
  job.catch(() => thumbnails.delete(index))
  thumbnails.set(index, job)
  return job
}

async function snapshot(index: number): Promise<string> {
  thumbRenderer ??= loadThree().then(T => {
    const renderer = new T.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power', preserveDrawingBuffer: true })
    renderer.setPixelRatio(1); renderer.setSize(256, 256, false)
    return { T, renderer }
  })
  const { T, renderer } = await thumbRenderer
  const dispose: (() => void)[] = []
  try {
    const object = await cosmeticObject(T, index, dispose)
    if (!object) throw new Error('missing')
    const scene = new T.Scene()
    scene.add(new T.AmbientLight(0xffffff, 2.2))
    const sun = new T.DirectionalLight(0xffffff, 1); sun.position.set(0.6, 1, 1.2); scene.add(sun)
    const frame = new T.Group(); frame.scale.set(1, -1, -1); frame.add(object)
    const turn = new T.Group(); turn.add(frame); scene.add(turn)
    // Capes face the viewer with their outer side (+z back in model space), everything else 3/4 front.
    turn.rotation.y = cosmeticInfo(index)?.type === 'CAPE' ? Math.PI : -0.45
    turn.updateMatrixWorld(true)
    const box = new T.Box3().setFromObject(turn)
    const center = box.getCenter(new T.Vector3()), size = box.getSize(new T.Vector3())
    turn.position.sub(center)
    const camera = new T.PerspectiveCamera(30, 1, 0.01, 100)
    const radius = Math.max(size.x, size.y, size.z * 0.8, 0.05) * 0.62
    camera.position.set(0, radius * 0.35, radius / Math.tan(15 * Math.PI / 180))
    camera.lookAt(0, 0, 0)
    renderer.setClearColor(0x000000, 0)
    renderer.render(scene, camera)
    return renderer.domElement.toDataURL('image/png')
  } finally { dispose.forEach(fn => fn()) }
}
