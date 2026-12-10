export type TextureKind = 'skin' | 'cape'
export const COSMETIC_TYPES = ['CAPE', 'WINGS', 'BACKPACK', 'PET', 'HAT'] as const
export type CosmeticType = typeof COSMETIC_TYPES[number]
export const MAX_TEXTURE_BYTES = 1024 * 1024

/** No remote input, URL fetching, SVG, animated PNG or oversized raster decoding. */
export function validateTexture(bytes: Uint8Array, kind: TextureKind): void {
  if (bytes.length < 45 || bytes.length > MAX_TEXTURE_BYTES) throw new Error('texture')
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (!signature.every((v, i) => bytes[i] === v)) throw new Error('texture')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const name = (i: number) => String.fromCharCode(...bytes.subarray(i, i + 4))
  if (view.getUint32(8) !== 13 || name(12) !== 'IHDR') throw new Error('texture')
  if (view.getUint32(16) !== 64 || view.getUint32(20) !== (kind === 'skin' ? 64 : 32)) throw new Error('texture')
  let end = false
  for (let i = 8; i + 12 <= bytes.length;) {
    const size = view.getUint32(i)
    const type = name(i + 4)
    if (size > bytes.length - i - 12 || type === 'acTL') throw new Error('texture')
    i += size + 12
    if (type === 'IEND') { end = true; if (size !== 0 || i !== bytes.length) throw new Error('texture'); break }
  }
  if (!end) throw new Error('texture')
}

export async function loadTexture(file: File, kind: TextureKind): Promise<string> {
  if (file.size > MAX_TEXTURE_BYTES || file.type !== 'image/png') throw new Error('texture')
  const bytes = new Uint8Array(await file.arrayBuffer())
  validateTexture(bytes, kind)
  const bitmap = await createImageBitmap(file)
  try {
    if (bitmap.width !== 64 || bitmap.height !== (kind === 'skin' ? 64 : 32)) throw new Error('texture')
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width; canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('texture')
    ctx.drawImage(bitmap, 0, 0)
    return canvas.toDataURL('image/png')
  } finally { bitmap.close() }
}

/** Original abstract mannequin + sample cape; not a launcher item or an entitlement. */
export function sampleTexture(kind: TextureKind, variant = 'orbit'): string {
  const canvas = document.createElement('canvas')
  canvas.width = 64; canvas.height = kind === 'skin' ? 64 : 32
  const c = canvas.getContext('2d')!
  c.fillStyle = kind === 'skin' ? '#9d8cff' : '#251e3d'
  c.fillRect(0, 0, 64, canvas.height)
  if (kind === 'skin') {
    c.fillStyle = '#30284d'; c.fillRect(0, 16, 64, 48)
    c.fillStyle = '#9d8cff66'; c.fillRect(0, 16, 64, 48)
    c.fillStyle = '#9d8cff'; c.fillRect(20, 20, 8, 12)
    c.fillStyle = '#c6ff3d'; c.fillRect(9, 11, 2, 1); c.fillRect(13, 11, 2, 1)
    c.fillRect(22, 22, 4, 2)
  } else {
    for (const x of [1, 12]) {
      c.fillStyle = variant === 'orbit' ? '#c6ff3d' : '#ff5fb0'
      c.fillRect(x, 1, 10, 2); c.fillRect(x, 15, 10, 2)
      if (variant === 'orbit') {
        c.fillRect(x + 2, 5, 5, 7)
        c.fillStyle = '#251e3d'; c.fillRect(x + 4, 4, 4, 6)
        c.fillStyle = '#c6ff3d'; c.fillRect(x + 7, 5, 1, 1)
      } else {
        for (let y = 4; y < 14; y++) c.fillRect(x + (y % 5), y, 3, 1)
      }
    }
  }
  return canvas.toDataURL('image/png')
}
