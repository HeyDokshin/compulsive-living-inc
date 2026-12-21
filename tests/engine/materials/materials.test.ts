import { describe, expect, it } from 'vitest'
import { fbm, periodicNoise, renderMaterial, renderSurface } from '../../../src/engine/materials/generate'
import { MaterialSchema, type MaterialDef } from '../../../src/engine/materials/schema'

const stone: MaterialDef = MaterialSchema.parse({
  id: 'test:stone',
  layers: [
    { kind: 'noise', colors: ['#8a8f9c', '#c9ccd4'], scale: 3, octaves: 6, relief: 1 },
    { kind: 'cracks', colors: ['#5a5e68', '#ffffff'], scale: 4, blend: 'multiply', relief: 1.5 },
    { kind: 'noise', colors: ['#9fbf7a'], scale: 2, mask: { scale: 3, threshold: 0.6, softness: 0.08 }, opacity: 0.7 },
  ],
})

const px = (data: Uint8ClampedArray, size: number, x: number, y: number) => {
  const o = (y * size + x) * 4
  return [data[o]!, data[o + 1]!, data[o + 2]!]
}
const diff = (a: number[], b: number[]) => Math.abs(a[0]! - b[0]!) + Math.abs(a[1]! - b[1]!) + Math.abs(a[2]! - b[2]!)

describe('procedural materials', () => {
  it('periodic noise wraps around its period', () => {
    for (const [x, y] of [
      [0.3, 0.7],
      [2.5, 1.1],
      [3.99, 0.01],
    ]) {
      expect(periodicNoise(x!, y!, 4, 4, 9)).toBeCloseTo(periodicNoise(x! + 4, y! - 4, 4, 4, 9), 10)
    }
    expect(fbm(0, 0.4, 3, 5, 0.5, 1, 256)).toBeCloseTo(fbm(1, 0.4, 3, 5, 0.5, 1, 256), 10)
  })

  it('is deterministic and opaque', () => {
    const a = renderMaterial(stone, 32)
    const b = renderMaterial(stone, 32)
    expect([...a]).toEqual([...b])
    for (let i = 3; i < a.length; i += 4) expect(a[i]).toBe(255)
  })

  it('tiles without a seam: the wrap is as smooth as any step inside', () => {
    const size = 64
    const d = renderMaterial(stone, size)
    let inside = 0
    let seam = 0
    for (let y = 0; y < size; y++) {
      inside += diff(px(d, size, 30, y), px(d, size, 31, y))
      seam += diff(px(d, size, size - 1, y), px(d, size, 0, y))
    }
    expect(seam).toBeLessThan(inside * 3 + size * 6)
  })

  it('keeps its look at every resolution: only the detail changes', () => {
    const mean = (size: number) => {
      const d = renderMaterial(stone, size)
      const m = [0, 0, 0]
      for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) m[c]! += d[i + c]!
      return m.map((v) => v / (size * size))
    }
    const small = mean(16)
    const big = mean(128)
    for (let c = 0; c < 3; c++) expect(Math.abs(small[c]! - big[c]!)).toBeLessThan(18)
  })

  it('every pattern renders', () => {
    for (const kind of [
      'fill',
      'noise',
      'ridged',
      'cells',
      'cracks',
      'strata',
      'wood',
      'boards',
      'grain',
      'fibers',
      'knit',
      'pebbles',
      'twill',
      'weave',
      'stripes',
      'dots',
      'stars',
      'hearts',
      'flowers',
      'checker',
      'waves',
      'marble',
      'terrazzo',
      'scales',
      'herringbone',
      'zigzag',
      'timber',
    ] as const) {
      const m = MaterialSchema.parse({ id: 't:' + kind, layers: [{ kind, colors: ['#000000', '#ffffff'] }] })
      const d = renderMaterial(m, 16)
      expect(d.some((v, i) => i % 4 !== 3 && Number.isFinite(v))).toBe(true)
    }
  })

  it('a half-timbered wall: dark beams on the panel edges, light infill inside', () => {
    const m = MaterialSchema.parse({ id: 't:timber', layers: [{ kind: 'timber', colors: ['#000000', '#ffffff'], scale: 2, params: { rows: 2, braces: 0 } }] })
    const size = 64
    const d = renderMaterial(m, size)
    const at = (x: number, y: number) => d[(y * size + x) * 4]!
    // the middle of a panel is infill, its edges (a post, a rail) are beam
    expect(at(16, 16)).toBeGreaterThan(180)
    expect(at(0, 16)).toBeLessThan(60)
    expect(at(16, 0)).toBeLessThan(60)
    expect(at(32, 40)).toBeLessThan(60)
    // with braces everywhere, a panel's middle lies on its brace
    const braced = renderMaterial(
      MaterialSchema.parse({ id: 't:braced', layers: [{ kind: 'timber', colors: ['#000000', '#ffffff'], scale: 2, params: { rows: 2, braces: 1 } }] }),
      size,
    )
    expect(braced[(16 * size + 16) * 4]!).toBeLessThan(60)
  })
})

describe('materials as surfaces', () => {
  const grass: MaterialDef = MaterialSchema.parse({
    id: 'test:grass',
    layers: [
      { kind: 'fill', colors: ['#406020'] },
      {
        kind: 'blades',
        colors: ['#305018', '#90c060'],
        scale: 6,
        relief: 1,
        params: { length: 2, width: 0.4 },
        mask: { kind: 'blades', scale: 6, threshold: 0.1, softness: 0.05, params: { length: 2, width: 0.4 }, seed: 1 },
      },
    ],
  })
  const size = 64
  const { color, normal } = renderSurface(grass, size)

  it('tell how they differ from their average, so the ground keeps its own color', () => {
    for (let c = 0; c < 4; c++) {
      let mean = 0
      let spread = 0
      for (let i = c; i < color.length; i += 4) mean += color[i]! / (size * size)
      for (let i = c; i < color.length; i += 4) spread += Math.abs(color[i]! - mean) / (size * size)
      expect(Math.abs(mean - 128)).toBeLessThan(6)
      expect(spread).toBeGreaterThan(3)
    }
  })

  it('lean every way about evenly: no light is baked in', () => {
    for (const c of [0, 1]) {
      let mean = 0
      for (let i = c; i < normal.length; i += 4) mean += normal[i]! / (size * size)
      expect(Math.abs(mean - 128)).toBeLessThan(6)
    }
  })

  it('tile without a seam', () => {
    let inside = 0
    let seam = 0
    for (let y = 0; y < size; y++) {
      inside += diff(px(color, size, 30, y), px(color, size, 31, y))
      seam += diff(px(color, size, size - 1, y), px(color, size, 0, y))
    }
    expect(seam).toBeLessThan(inside * 3 + size * 6)
  })
})
