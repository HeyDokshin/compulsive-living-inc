import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ICON_FILES, OFFLINE_FILES, manifest, serviceWorker } from '../../../tools/pwa'
import { appHeight } from '../../../src/engine/session/install'

describe('installable game', () => {
  it('every icon of the manifest is a PNG of the size it says', () => {
    const { icons } = JSON.parse(manifest()) as { icons: { src: string; sizes: string }[] }
    expect(icons.map((i) => i.src)).toEqual(ICON_FILES)
    for (const { src, sizes } of icons) {
      const png = readFileSync(`tools/icons/${src}`)
      expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes)
      expect(png[25], 'no alpha: iOS paints it black').toBe(2)
    }
  })

  it('the manifest names the game and has an icon Android may cut', () => {
    const m = JSON.parse(manifest())
    expect(m.name).toBe('Compulsive Living')
    expect(m.start_url).toBe('./')
    expect(m.icons.some((i: { purpose: string }) => i.purpose === 'maskable')).toBe(true)
  })

  it('the service worker keeps the files under a cache named by version', () => {
    const sw = serviceWorker('9.9.9')
    expect(sw).toContain("'compulsive-living-9.9.9'")
    expect(OFFLINE_FILES.length).toBeGreaterThan(0)
    for (const f of OFFLINE_FILES) expect(sw).toContain(JSON.stringify(f))
    expect(() => new Function(sw)).not.toThrow() // valid script
  })
})

describe('an installed iPhone app fills its screen', () => {
  it('takes the screen height the way the phone is held (iOS reports the screen upright)', () => {
    expect(appHeight(390, 844, false)).toBe(844)
    expect(appHeight(390, 844, true)).toBe(390)
    expect(appHeight(844, 390, false)).toBe(844)
  })
})
