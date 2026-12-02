import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { ICON_SIZES, icon, manifest, serviceWorker } from '../tools/build/pwa'

describe('install and offline files', () => {
  it('draws the icons as real PNGs of their size, with opaque middles and see-through corners', () => {
    for (const size of ICON_SIZES) {
      const png = icon(size)
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
      expect(png.readUInt32BE(16)).toBe(size) // IHDR width
      expect(png.readUInt32BE(20)).toBe(size) // height
      const idat = png.indexOf('IDAT')
      const rows = inflateSync(png.subarray(idat + 4, idat + 4 + png.readUInt32BE(idat - 4)))
      const alpha = (x: number, y: number) => rows[y * (size * 4 + 1) + 1 + x * 4 + 3]
      expect(alpha(size / 2, size / 2)).toBe(255)
      expect(alpha(0, 0)).toBe(0)
    }
  })

  it('names the icons in the manifest and keeps them in the service worker, per version', () => {
    const m = JSON.parse(manifest('1.2.3')) as { icons: Array<{ src: string; sizes: string }>; start_url: string }
    expect(m.icons.map((i) => i.sizes)).toEqual(ICON_SIZES.map((s) => `${s}x${s}`))
    expect(m.start_url).toBe('./')
    const sw = serviceWorker('1.2.3', ['index.html', 'icon-192.png'])
    expect(sw).toContain("'compulsive-living-1.2.3'")
    expect(sw).toContain('"index.html"')
    expect(() => new Function(sw)).not.toThrow() // it is valid JavaScript
  })
})
