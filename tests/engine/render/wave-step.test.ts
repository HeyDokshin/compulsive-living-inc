import { describe, expect, it } from 'vitest'
import {
  WAVE_CELL,
  WAVE_PARAMS,
  WAVE_SIZE,
  WaveWindow,
  fillLevels,
  packWaveParams,
  stepWaves,
  waterLevelAt,
  waveField,
  waveLevels,
  type WaveFrame,
} from '../../../src/engine/render/waveStep'

const N = WAVE_SIZE
const at = (f: Float32Array, x: number, y: number) => f[(y * N + x) * 2]!
/** Open water everywhere (level 8), or with a strip of land. */
const levels = (land?: (x: number, y: number) => boolean) => {
  const l = new Float32Array((N + 2) * (N + 2)).fill(8)
  if (land) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (land(x, y)) l[(y + 1) * (N + 2) + x + 1] = -1
  return l
}
const frame = (impulses: WaveFrame['impulses'] = []): WaveFrame => ({ originX: 100, originZ: 40, shiftX: 0, shiftZ: 0, hasPrevious: true, impulses })
/** A stone dropped in the middle of the field. */
const stone = { x: 100 + (N / 2) * WAVE_CELL, z: 40 + (N / 2) * WAVE_CELL, radius: 0.5, strength: 1, dirX: 0, dirZ: 0, level: 8 }
const run = (steps: number, level = levels(), first = [stone]) => {
  let a = waveField()
  let b = waveField()
  for (let i = 0; i < steps; i++) {
    stepWaves(a, b, level, frame(i === 0 ? first : []))
    ;[a, b] = [b, a]
  }
  return a
}

describe('a step of the ripples on the water', () => {
  it('still water stays still', () => {
    const f = run(5, levels(), [])
    expect(f.filter((v) => v !== 0)).toHaveLength(0)
  })

  it('a stone raises the water where it fell, and a ring runs out from it, the same on every side', () => {
    const one = run(1)
    expect(at(one, N / 2, N / 2)).toBeGreaterThan(0.02)
    expect(at(one, N / 2 + 20, N / 2)).toBe(0)
    const later = run(40)
    const far = Math.abs(at(later, N / 2 + 14, N / 2))
    expect(far).toBeGreaterThan(1e-4)
    // the field's cells are centred half a cell off the stone: mirror cells are those equally far from it
    expect(at(later, N / 2 + 14, N / 2)).toBeCloseTo(at(later, N / 2 - 15, N / 2), 6)
    expect(at(later, N / 2, N / 2 + 14)).toBeCloseTo(at(later, N / 2 + 14, N / 2), 6)
  })

  it('heights and speeds stay within their bounds, and the ripples die away', () => {
    const f = run(30, levels(), [stone, { ...stone, x: stone.x + 1 }, { ...stone, z: stone.z - 1 }])
    for (let i = 0; i < f.length; i += 2) {
      expect(Math.abs(f[i]!)).toBeLessThanOrEqual(0.22)
      expect(Math.abs(f[i + 1]!)).toBeLessThanOrEqual(0.13)
    }
    const end = run(900)
    let most = 0
    for (let i = 0; i < end.length; i += 2) most = Math.max(most, Math.abs(end[i]!))
    expect(most).toBeLessThan(1e-3)
  })

  it('land stays dry, and the ripple does not cross it', () => {
    // a wall of land right of the stone, the whole height of the field
    const wall = (x: number) => x >= N / 2 + 6 && x < N / 2 + 9
    const f = run(60, levels(wall))
    for (let y = 0; y < N; y++) for (let x = N / 2 + 6; x < N / 2 + 9; x++) expect(at(f, x, y)).toBe(0)
    let beyond = 0
    for (let y = 0; y < N; y++) for (let x = N / 2 + 9; x < N; x++) beyond = Math.max(beyond, Math.abs(at(f, x, y)))
    expect(beyond).toBe(0)
    expect(Math.abs(at(f, N / 2 - 10, N / 2))).toBeGreaterThan(1e-4)
  })

  it('a stone thrown into another body of water (another level) does not stir this one', () => {
    const f = run(3, levels(), [{ ...stone, level: 9 }])
    expect(f.filter((v) => v !== 0)).toHaveLength(0)
  })

  it('when the field moves with the camera by whole cells, the ripples stay where they were in the world', () => {
    const a = run(20)
    const b = waveField()
    stepWaves(a, b, levels(), { ...frame(), originX: 101, shiftX: 4 })
    const still = waveField()
    stepWaves(a, still, levels(), frame())
    // one block is four cells: what was at x is now at x − 4
    expect(at(b, N / 2 - 4, N / 2)).toBeCloseTo(at(still, N / 2, N / 2), 6)
    expect(at(b, N / 2 + 2, N / 2 + 3)).toBeCloseTo(at(still, N / 2 + 6, N / 2 + 3), 6)
  })

  it('a wake behind a swimmer is laid along its heading, not all round', () => {
    const f = run(1, levels(), [{ ...stone, radius: 1, dirX: 1, dirZ: 0 }])
    // behind it (to the west when it heads east) the water is stirred; ahead of it, not
    let behind = 0
    let ahead = 0
    for (let d = 1; d < 8; d++) {
      behind = Math.max(behind, Math.abs(at(f, N / 2 - d, N / 2 + 1)), Math.abs(at(f, N / 2 - d, N / 2 - 2)))
      ahead = Math.max(ahead, Math.abs(at(f, N / 2 + d, N / 2 + 1)), Math.abs(at(f, N / 2 + d, N / 2 - 2)))
    }
    expect(behind).toBeGreaterThan(1e-4)
    expect(ahead).toBe(0)
  })
})

describe('what the step is told of the island', () => {
  // a 4 × 2 island map: r is the level, g says it is water, b that waves may run on it
  const data = Uint8Array.from([8, 255, 255, 0, 8, 255, 0, 0, 9, 255, 255, 0, 0, 0, 0, 0, 8, 255, 255, 0, 8, 255, 255, 0, 8, 255, 255, 0, 8, 255, 255, 0])
  const shore = { data, originX: 10, originZ: 20, sizeX: 4, sizeZ: 2, mask: true, sea: 8 }

  it('reads the level of the water under a point; land and masked water are dry; past the map lies the sea', () => {
    expect(waterLevelAt(shore, 10.5, 20.5)).toBe(8)
    expect(waterLevelAt(shore, 11.5, 20.5)).toBe(-1)
    expect(waterLevelAt({ ...shore, mask: false }, 11.5, 20.5)).toBe(8)
    expect(waterLevelAt(shore, 12.2, 20.9)).toBe(9)
    expect(waterLevelAt(shore, 13.5, 20.5)).toBe(-1)
    expect(waterLevelAt(shore, 9.9, 20.5)).toBe(8)
    expect(waterLevelAt(shore, 12, 22)).toBe(8)
    expect(waterLevelAt({ ...shore, data: null, sea: 5 }, 11.5, 20.5)).toBe(5)
  })

  it('fills the levels under the field with one more cell on every side', () => {
    const levels = waveLevels()
    fillLevels(levels, shore, 10, 20)
    const row = N + 2
    // cell (0, 0) is centred at (10.125, 20.125); the cell left of it lies in the sea past the map
    expect(levels[row + 1]).toBe(8)
    expect(levels[row]).toBe(8)
    // cells 4…7 of the first row lie over the second column of the map: masked water
    expect(levels[row + 1 + 4]).toBe(-1)
    expect(levels[row + 1 + 8]).toBe(9)
  })

  it('packs a step for the GPU: the field, then twelve impulses of eight numbers', () => {
    const out = new Float32Array(WAVE_PARAMS)
    out.fill(7)
    const wave = { x: 1, z: 2, radius: 0.5, strength: 0.75, dirX: 0, dirZ: 1, level: 9 }
    packWaveParams(out, 100, 40, 4, -8, true, [wave, wave], 1)
    expect(Array.from(out.subarray(0, 8))).toEqual([100, 40, 4, -8, 1, 1, 0, 0])
    expect(Array.from(out.subarray(8, 16))).toEqual([1, 2, 0.5, 0.75, 0, 1, 9, 0])
    expect(out.length).toBe(8 + 12 * 8)
    packWaveParams(out, 100, 40, 0, 0, false, [wave], 0)
    expect(Array.from(out.subarray(4, 6))).toEqual([0, 0])
  })
})

describe('where the field lies as the camera moves', () => {
  it('centres on the point at first, then stays until the point has gone four blocks from the middle', () => {
    const w = new WaveWindow()
    expect(w.follow(74.5, 11.5, false)).toBe(true)
    expect([w.originX, w.originZ]).toEqual([58, -5])
    w.stepped()
    expect(w.follow(77, 13, true)).toBe(false)
    expect([w.originX, w.originZ]).toEqual([58, -5])
    expect(w.follow(80.5, 13, true)).toBe(true)
    expect([w.originX, w.originZ]).toEqual([64, -3])
  })

  it('tells of a move in cells, and to one step only: the next step must not move the ripples again', () => {
    const w = new WaveWindow()
    w.follow(74.5, 11.5, true)
    expect([w.shiftX, w.shiftZ]).toEqual([58 * 4, -5 * 4])
    w.stepped()
    expect([w.shiftX, w.shiftZ]).toEqual([0, 0])
    w.follow(75, 11.5, true)
    expect([w.shiftX, w.shiftZ]).toEqual([0, 0])
    w.follow(80.5, 11.5, true)
    expect([w.shiftX, w.shiftZ]).toEqual([24, 0])
  })
})
