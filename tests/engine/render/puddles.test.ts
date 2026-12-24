/** Puddles: where they stand after rain, how much the ground drinks, and the sky they mirror. */
import { describe, expect, it } from 'vitest'
import { puddleAt, puddleField, puddleSky } from '../../../src/engine/render/puddles'

describe('puddles', () => {
  const REACH = 0.26
  const share = (wet: number) => {
    let n = 0
    let covered = 0
    for (let x = 0; x < 160; x += 0.5)
      for (let z = 0; z < 160; z += 0.5) {
        n++
        if (puddleAt(x, z, wet, REACH) > 0.5) covered++
      }
    return covered / n
  }
  it('stand in hollows after rain, more of them the wetter it is, and never drown the island', () => {
    expect(share(0)).toBe(0)
    expect(share(0.4)).toBeLessThan(share(1))
    expect(share(1)).toBeGreaterThan(0.03)
    expect(share(1)).toBeLessThan(0.25)
  })
  it('lie in the deepest hollows first', () => {
    for (let x = 0; x < 60; x += 0.7)
      for (let z = 0; z < 60; z += 0.7) {
        expect(puddleField(x, z)).toBeGreaterThanOrEqual(0)
        expect(puddleAt(x, z, 1, REACH)).toBeGreaterThanOrEqual(puddleAt(x, z, 0.5, REACH))
      }
  })
})

describe('ground that soaks', () => {
  it('keeps fewer puddles the more it drinks, and none when it drinks all', () => {
    const pooled = (soaks: number) => {
      let n = 0
      for (let x = 0; x < 60; x++) for (let z = 0; z < 60; z++) n += puddleAt(x * 0.5, z * 0.5, 1, 0.4, soaks)
      return n
    }
    expect(pooled(0.14)).toBeGreaterThan(0)
    expect(pooled(0.14)).toBeLessThan(pooled(0))
    expect(pooled(1)).toBe(0)
  })
})

describe('the sky a puddle mirrors', () => {
  const bg = [0.5, 0.6, 0.85] as const
  const at = (gloom: number, dim = 0.8) => {
    const out: [number, number, number] = [0, 0, 0]
    puddleSky(bg, gloom, dim, out)
    return out
  }
  it('is the sky, a little greyer, on a bright day', () => {
    expect(at(0)[0]).toBeCloseTo(0.575)
    expect(at(0)[1]).toBeCloseTo(0.625)
    expect(at(0)[2]).toBeCloseTo(0.75)
  })
  it('is darker the gloomier the day, and never black', () => {
    for (let c = 0; c < 3; c++) {
      expect(at(0.72)[c]).toBeLessThan(at(0.3)[c]!)
      expect(at(0.3)[c]).toBeLessThan(at(0)[c]!)
      expect(at(1)[c]).toBeGreaterThan(0)
    }
  })
  it('stays as it was where it is not to be dimmed', () => {
    expect(at(0.72, 0)).toEqual(at(0))
  })
  it('writes into what it is given', () => {
    const out: [number, number, number] = [0, 0, 0]
    puddleSky(bg, 0.5, 0.8, out)
    expect(out).toEqual(at(0.5))
    expect(out[0]).toBeGreaterThan(0)
  })
})
