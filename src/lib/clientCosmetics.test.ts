/// <reference types="node" />

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { CLIENT_COSMETICS } from '../data/clientCosmetics'
import { CLIENT_COSMETICS_COPY } from '../i18n/clientCosmetics'
import { clientAssetUrl, parseClientGeometry } from './clientCosmetics'
import audit from '../../docs/COSMETICS_ASSET_AUDIT.json'
const root = 'public/cosmetics/client/'
describe('pinned owner-authorized client assets', () => {
  it('includes only the audited complete 51 pairs, not the 73 exclusions', () => {
    expect(CLIENT_COSMETICS).toEqual(audit.included)
    expect(CLIENT_COSMETICS).toHaveLength(51)
    expect(audit.excluded).toHaveLength(73)
    expect(audit.excluded.filter(x => x.reason.includes('LuckyVIP'))).toHaveLength(72)
    expect(audit.excluded.find(x => x.index === 63)?.reason).toContain('No matching bundled PNG')
    expect(new Set(CLIENT_COSMETICS.map(x => x.index)).size).toBe(51)
    expect(readdirSync(root).length).toBe(102)
    for (const x of audit.excluded) expect(CLIENT_COSMETICS.some(a => a.index === x.index)).toBe(false)
    expect(CLIENT_COSMETICS.reduce<Record<string, number>>((sum, x) => ({ ...sum, [x.type]: (sum[x.type] ?? 0) + 1 }), {}))
      .toEqual({ CAPE: 14, WINGS: 10, HAT: 21, PET: 6 })
  })
  it.each(CLIENT_COSMETICS)('validates real PNG and bounded nonempty geometry #$index', item => {
    const bytes = readFileSync(`${root}${item.index}.png`)
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(item.textureSha256)
    expect([...bytes.subarray(0, 8)]).toEqual([137,80,78,71,13,10,26,10])
    expect(bytes.readUInt32BE(16)).toBe(item.textureWidth)
    expect(bytes.readUInt32BE(20)).toBe(item.textureHeight)
    expect(Math.max(item.textureWidth, item.textureHeight)).toBeLessThanOrEqual(4096)
    const g = parseClientGeometry(JSON.parse(readFileSync(`${root}${item.index}.json`, 'utf8')))
    expect(Math.max(...g.positions) - Math.min(...g.positions)).toBeGreaterThan(0)
    if (item.frames > 1) {
      const vs = g.uv.filter((_, i) => i % 2)
      expect(Math.min(...vs)).toBeGreaterThanOrEqual(1 - 1 / item.frames - .000001)
      expect(Math.max(...vs)).toBeLessThanOrEqual(1)
    }
  })
  it('has complete language and empty-type / fallback wording', () => {
    for (const copy of Object.values(CLIENT_COSMETICS_COPY)) {
      expect(Object.keys(copy).sort()).toEqual(Object.keys(CLIENT_COSMETICS_COPY.en).sort())
      for (const value of Object.values(copy)) expect(value.length).toBeGreaterThan(0)
    }
  })
})
describe('bounded geometry decoder and fixed local asset paths', () => {
  const valid = { positions: [0,0,0, 1,0,0, 1,1,0, 0,1,0], uv: [0,0,1,0,1,1,0,1], indices: [0,1,2,0,2,3] }
  it('accepts a quad and only fixed local asset indices', () => {
    expect(parseClientGeometry(valid)).toBe(valid)
    expect(clientAssetUrl(0, 'png')).toMatch(/cosmetics\/client\/0.png$/)
    for (const index of [-1, 256, NaN, 1.5, Infinity]) expect(() => clientAssetUrl(index, 'json')).toThrow()
  })
  it.each([
    null, {}, { ...valid, positions: [] }, { ...valid, positions: [NaN, ...valid.positions.slice(1)] },
    { ...valid, positions: [Infinity, ...valid.positions.slice(1)] },
    { ...valid, positions: [10000, ...valid.positions.slice(1)] },
    { ...valid, positions: new Array(300003).fill(0) },
    { ...valid, uv: [0] }, { ...valid, uv: ['x', ...valid.uv.slice(1)] },
    { ...valid, indices: [0,1,4,0,2,3] }, { ...valid, indices: [0,1,-1,0,2,3] },
    { ...valid, indices: [0,1,1.5,0,2,3] }, { ...valid, indices: [0,1] },
    { ...valid, indices: new Array(150003).fill(0) },
  ])('rejects malformed, nonfinite, oversized or out-of-range geometry', value => {
    expect(() => parseClientGeometry(value)).toThrow('geometry')
  })
})
