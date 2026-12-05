import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { ICON_SIZES, OFFLINE_FILES, crc32, encodePng, iconPixels, manifest, serviceWorker } from '../tools/pwa'
import { fullHeight } from '../src/engine/session/install'

describe('installable game', () => {
  it('crc32 matches the PNG reference value', () => {
    expect(crc32(new TextEncoder().encode('IEND'))).toBe(0xae426082)
  })

  it('icons are valid PNGs with the right size and pixels', () => {
    const size = 16
    const px = iconPixels(size)
    expect(px.length).toBe(size * size * 4)
    expect(px.every((v, i) => i % 4 !== 3 || v === 255)).toBe(true) // opaque: full bleed
    const png = encodePng(size, size, px)
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
    const dv = new DataView(png.buffer, png.byteOffset)
    expect(dv.getUint32(16)).toBe(size) // IHDR width
    expect(dv.getUint32(20)).toBe(size) // IHDR height
    // every chunk's CRC is right, and IDAT unpacks back to the pixels
    let o = 8
    let idat: Uint8Array | null = null
    while (o < png.length) {
      const len = dv.getUint32(o)
      const type = String.fromCharCode(...png.subarray(o + 4, o + 8))
      expect(dv.getUint32(o + 8 + len)).toBe(crc32(png.subarray(o + 4, o + 8 + len)))
      if (type === 'IDAT') idat = png.subarray(o + 8, o + 8 + len)
      o += 12 + len
    }
    const raw = inflateSync(idat!)
    expect(raw.length).toBe((size * 4 + 1) * size)
    expect([...raw.subarray(1, 5)]).toEqual([...px.subarray(0, 4)])
  })

  it('the manifest names the game and lists every icon', () => {
    const m = JSON.parse(manifest())
    expect(m.name).toBe('Compulsive Living')
    expect(m.start_url).toBe('./')
    for (const s of ICON_SIZES) expect(m.icons.some((i: { src: string }) => i.src === `icon-${s}.png`)).toBe(true)
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
  })

  it('the service worker keeps the files under a cache named by version', () => {
    const sw = serviceWorker('9.9.9')
    expect(sw).toContain("'compulsive-living-9.9.9'")
    for (const f of OFFLINE_FILES) expect(sw).toContain(JSON.stringify(f))
    expect(() => new Function(sw)).not.toThrow() // valid script
  })
})

describe('an installed iPhone app fills its screen', () => {
  it('a window short of the screen by the status bar gets the screen height', () => {
    expect(fullHeight(785, 390, 844)).toBe(844) // upright, Dynamic Island: 59 short
    expect(fullHeight(888, 430, 932)).toBe(932)
  })
  it('a window that fills the screen, or is short by something else, is left alone', () => {
    expect(fullHeight(844, 390, 844)).toBeNull()
    expect(fullHeight(390, 390, 844)).toBeNull() // on its side: the screen is reported upright
    expect(fullHeight(600, 390, 844)).toBeNull() // a keyboard, not a status bar
  })
})
