import { describe, expect, it } from 'vitest'
import { COSMETIC_TYPES, loadTexture, MAX_TEXTURE_BYTES, validateTexture } from './cosmetics'
import { COSMETICS_COPY } from '../i18n/cosmetics'

function png(width = 64, height = 32, animation = false) {
  const out = new Uint8Array(animation ? 57 : 45)
  out.set([137,80,78,71,13,10,26,10])
  const v = new DataView(out.buffer)
  v.setUint32(8,13); out.set([73,72,68,82],12)
  v.setUint32(16,width); v.setUint32(20,height)
  if (animation) out.set([97,99,84,76],37)
  out.set([73,69,78,68], animation ? 49 : 37)
  return out
}

describe('cosmetics texture trust boundary', () => {
  it('accepts exact static standard UV dimensions', () => {
    expect(() => validateTexture(png(),'cape')).not.toThrow()
    expect(() => validateTexture(png(64,64),'skin')).not.toThrow()
  })
  it.each([
    ['oversized width', png(0xffffffff,32)],
    ['oversized height', png(64,0xffffffff)],
    ['wrong UV', png(32,64)],
    ['empty', new Uint8Array()],
    ['SVG', new TextEncoder().encode('<svg onload="alert(1)"/>')],
    ['URL', new TextEncoder().encode('https://evil.invalid/a.png')],
    ['javascript URL', new TextEncoder().encode('javascript:alert(document.cookie)')],
    ['animated PNG', png(64,32,true)],
    ['too large', new Uint8Array(MAX_TEXTURE_BYTES+1)],
    ['truncated', png().slice(0,40)],
  ])('rejects %s before image decoding', (_, bytes) => {
    expect(() => validateTexture(bytes,'cape')).toThrow('texture')
  })
  it('rejects malformed chunks and trailing payloads', () => {
    const bad = png(); new DataView(bad.buffer).setUint32(33,0xffffffff)
    expect(() => validateTexture(bad,'cape')).toThrow()
    const extra = new Uint8Array(46); extra.set(png())
    expect(() => validateTexture(extra,'cape')).toThrow()
  })
  it('does not conflate skin/cape dimensions', () => {
    expect(() => validateTexture(png(),'skin')).toThrow()
    expect(() => validateTexture(png(64,64),'cape')).toThrow()
  })
  it('rejects MIME lies before reading input', async () => {
    const file = { size: 100, type: 'image/svg+xml', arrayBuffer: () => { throw new Error('must not read') } }
    await expect(loadTexture(file as unknown as File,'cape')).rejects.toThrow('texture')
  })
  it('mirrors the five client enum types without inventing skin entitlements', () => {
    expect(COSMETIC_TYPES).toEqual(['CAPE','WINGS','BACKPACK','PET','HAT'])
  })
  it('has complete nonempty UA/EN/RU wording', () => {
    for (const d of Object.values(COSMETICS_COPY)) {
      expect(Object.keys(d).sort()).toEqual(Object.keys(COSMETICS_COPY.en).sort())
      for (const value of Object.values(d)) expect(value.length).toBeGreaterThan(0)
    }
  })
})
