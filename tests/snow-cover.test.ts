import { describe, expect, it } from 'vitest'
import { goneAt, hash12, noise2, snowBuries, snowDrift, snowLift } from '../src/engine/render/snowCover'

describe('snow slabs on the CPU', () => {
  const look = (snow: number) => ({ snow, depth: 0.3, edge: 0.05 })

  it('hashes and noises into 0…1', () => {
    for (let i = 0; i < 500; i++) {
      const x = i * 1.37 - 200
      const y = i * 0.71 + 50
      expect(hash12(x, y)).toBeGreaterThanOrEqual(0)
      expect(hash12(x, y)).toBeLessThan(1)
      expect(noise2(x * 0.1, y * 0.1)).toBeGreaterThanOrEqual(0)
      expect(noise2(x * 0.1, y * 0.1)).toBeLessThanOrEqual(1)
    }
  })

  it('lies nowhere without snow, and never thicker than a slab', () => {
    for (let x = 0; x < 64; x += 0.7)
      for (let z = 0; z < 64; z += 0.9) {
        expect(snowLift(x, z, look(0))).toBe(0)
        const h = snowLift(x, z, look(0.8))
        expect(h).toBeGreaterThanOrEqual(0)
        expect(h).toBeLessThanOrEqual(0.3 + 1e-9)
      }
  })

  it('covers more ground as it gets deeper: patches, then nearly everything', () => {
    const share = (snow: number) => {
      let n = 0
      let covered = 0
      for (let x = 0; x < 96; x += 0.5)
        for (let z = 0; z < 96; z += 0.5) {
          n++
          if (snowLift(x, z, look(snow)) > 0.15) covered++
        }
      return covered / n
    }
    const light = share(0.35)
    const deep = share(1)
    expect(light).toBeGreaterThan(0.02)
    expect(light).toBeLessThan(0.6)
    expect(deep).toBeGreaterThan(0.95)
  })

  it('is a smooth surface: a short step changes the height a little', () => {
    let worst = 0
    for (let x = 0; x < 48; x += 0.05) worst = Math.max(worst, Math.abs(snowLift(x + 0.01, 7.3, look(0.5)) - snowLift(x, 7.3, look(0.5))))
    expect(worst).toBeLessThan(0.05)
    // and the drift itself is continuous
    expect(Math.abs(snowDrift(10.001, 3) - snowDrift(10, 3))).toBeLessThan(0.01)
  })

  it('buries plants only where a full slab lies, and never where it was shovelled', () => {
    const gone = { data: new Uint8Array(9).fill(255), sizeX: 3, sizeZ: 3, originX: 10, originZ: 20 }
    let buried = 0
    for (let x = 0; x < 48; x += 0.5)
      for (let z = 0; z < 48; z += 0.5) {
        expect(snowBuries(x, z, look(0))).toBe(false)
        expect(snowBuries(x, z, look(1))).toBe(true)
        if (!snowBuries(x, z, look(0.5))) continue
        buried++
        expect(snowLift(x, z, look(0.5))).toBeGreaterThan(0)
      }
    expect(buried).toBeGreaterThan(0)
    expect(snowBuries(11.5, 21.5, { ...look(1), gone })).toBe(false)
  })

  it('is gone where it was shovelled, and only there', () => {
    const gone = { data: new Uint8Array(9), sizeX: 3, sizeZ: 3, originX: 10, originZ: 20 }
    gone.data[4] = 255
    expect(goneAt(gone, 11.5, 21.5)).toBe(1)
    expect(goneAt(gone, 10.5, 21.5)).toBe(0)
    expect(snowLift(11.5, 21.5, look(1))).toBeGreaterThan(0)
    expect(snowLift(11.5, 21.5, { ...look(1), gone })).toBe(0)
    expect(snowLift(12.5, 22.5, { ...look(1), gone })).toBe(snowLift(12.5, 22.5, look(1)))
  })

  it('leaves no sliver between cleared cells that meet, at a side or a corner', () => {
    const gone = { data: new Uint8Array(16), sizeX: 4, sizeZ: 4, originX: 0, originZ: 0 }
    gone.data[1 + 1 * 4] = gone.data[2 + 2 * 4] = 255
    expect(goneAt(gone, 2, 2)).toBe(1) // the corner they share
    gone.data[2 + 1 * 4] = 255
    for (let x = 1.1; x < 2.95; x += 0.1) expect(goneAt(gone, x, 1.5), `${x}`).toBeGreaterThan(0.8)
  })

  describe('on trails', () => {
    /** A trail along z through the middle column of five. */
    const wear = { data: new Uint8Array(5 * 40), sizeX: 5, sizeZ: 40, originX: 0, originZ: 0 }
    for (let z = 0; z < 40; z++) wear.data[2 + z * 5] = 255
    const on = (thin: number) => ({ ...look(1), trail: wear, thin })

    it('lies as it did when trails are not to show', () => {
      for (let z = 1; z < 39; z += 0.7) expect(snowLift(2.5, z, on(0))).toBe(snowLift(2.5, z, look(1)))
    })

    it('is thinner than beside them, and never below the ground', () => {
      for (let z = 1; z < 39; z += 0.7)
        for (const thin of [0.3, 0.7, 1]) {
          const h = snowLift(2.5, z, on(thin))
          expect(h).toBeGreaterThanOrEqual(0)
          expect(h).toBeLessThan(snowLift(0.2, z, on(thin)))
        }
    })

    it('slopes down to them without a step', () => {
      let worst = 0
      for (let x = 0; x < 5; x += 0.01) worst = Math.max(worst, Math.abs(snowLift(x + 0.01, 9.5, on(0.7)) - snowLift(x, 9.5, on(0.7))))
      expect(worst).toBeLessThan(0.02)
    })

    it('what would stick out of the thin snow is not taken for buried', () => {
      expect(snowBuries(2.5, 9.5, on(0.9))).toBe(false)
      expect(snowBuries(0.2, 9.5, on(0.9))).toBe(true)
    })
  })
})
