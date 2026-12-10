import type { CosmeticType } from './cosmetics'
export interface ClientCosmetic {
  index: number; name: string; type: CosmeticType; frames: number
  textureWidth: number; textureHeight: number; embeddedTextureMatches: boolean
  canonicalModelSha256: string; textureSha256: string
}
export interface ClientGeometry { positions: number[]; uv: number[]; indices: number[] }
export function parseClientGeometry(value: unknown): ClientGeometry {
  if (!value || typeof value !== 'object') throw new Error('geometry')
  const g = value as Record<string, unknown>
  if (!Array.isArray(g.positions) || g.positions.length < 12 || g.positions.length > 300000 || g.positions.length % 3
    || !Array.isArray(g.uv) || g.uv.length !== g.positions.length / 3 * 2
    || !Array.isArray(g.indices) || g.indices.length < 6 || g.indices.length > 150000 || g.indices.length % 3) throw new Error('geometry')
  const vertices = g.positions.length / 3
  if (![...g.positions, ...g.uv].every(v => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 10000)
    || !g.indices.every(v => Number.isInteger(v) && v >= 0 && v < vertices)) throw new Error('geometry')
  return g as unknown as ClientGeometry
}
/** Only importer-generated integer indices, never caller-provided URLs or file paths. */
export function clientAssetUrl(index: number, kind: 'png' | 'json'): string {
  if (!Number.isInteger(index) || index < 0 || index > 255) throw new Error('asset')
  return `${import.meta.env.BASE_URL}cosmetics/client/${index}.${kind}`
}
