import { describe, expect, it } from 'vitest'
import { VoxelWorld } from '../../../src/engine/world/VoxelWorld'
import { generateWorld, type WorldGenStep } from '../../../src/engine/world/WorldGen'
import { sampleLight, DEFAULT_LIGHT_KEYS, sunHour } from '../../../src/engine/render/dayCycle'

const opts = { seed: 42, chunksX: 2, chunksZ: 2, height: 16 }

describe('generateWorld', () => {
  it('runs enabled steps by order, isolates failures, shares data', async () => {
    const calls: string[] = []
    const steps: WorldGenStep[] = [
      { id: 't:voxels', order: 400, run: (ctx) => void (calls.push('voxels'), ctx.world.fillColumn(0, 0, 0, ctx.data.h as number, ctx.block('t:stone'))) },
      { id: 't:shape', order: 100, run: (ctx) => void (calls.push('shape'), (ctx.data.h = 5)) },
      {
        id: 't:broken',
        order: 200,
        run: () => {
          throw new Error('boom')
        },
      },
      { id: 't:off', order: 300, enabled: false, run: () => void calls.push('off') },
    ]
    const w = new VoxelWorld()
    const report = await generateWorld(w, steps, opts)
    expect(calls).toEqual(['shape', 'voxels'])
    expect(report.steps.find((s) => s.id === 't:broken')?.error).toBe('boom')
    expect(w.surfaceY(0, 0)).toBe(5)
    expect(w.dirty.size).toBe(4)
  })

  it('is deterministic per seed and per salt', async () => {
    const sample = async (seed: number) => {
      let v: number[] = []
      await generateWorld(new VoxelWorld(), [{ id: 't:a', order: 1, run: (ctx) => void (v = [ctx.rng('a')(), ctx.noise('n')(1.5, 2.5)]) }], { ...opts, seed })
      return v
    }
    expect(await sample(1)).toEqual(await sample(1))
    expect(await sample(1)).not.toEqual(await sample(2))
  })
})

describe('day cycle', () => {
  it('is bright at noon, dark at midnight, and wraps', () => {
    const noon = sampleLight(DEFAULT_LIGHT_KEYS, 12, 35, 60)
    const night = sampleLight(DEFAULT_LIGHT_KEYS, 0, 35, 60)
    expect(noon.sunIntensity).toBeGreaterThan(1.5)
    expect(night.sunIntensity).toBeLessThan(noon.sunIntensity / 2)
    expect(night.isNight).toBe(true)
    expect(noon.dir[1]).toBeGreaterThan(0.8)
    expect(sampleLight(DEFAULT_LIGHT_KEYS, 23.9, 35, 60).sunIntensity).toBeCloseTo(sampleLight(DEFAULT_LIGHT_KEYS, -0.1, 35, 60).sunIntensity)
  })
  it('lays the day of light between sunrise and sunset', () => {
    expect(sunHour(6, 6, 20)).toBeCloseTo(6)
    expect(sunHour(13, 6, 20)).toBeCloseTo(12)
    expect(sunHour(20, 6, 20)).toBeCloseTo(18)
    expect(sunHour(19, 6, 20)).toBeLessThan(18) // still day an hour before an eight o'clock sunset
    expect(sunHour(1, 6, 20)).toBeCloseTo(0) // the middle of the night
    expect(sunHour(12.25, 8.5, 16)).toBeCloseTo(12) // a short winter day
    expect(sunHour(15, 6, 18)).toBeCloseTo(15)
    for (let h = 0; h < 24; h += 0.25) expect(sunHour(h + 0.25, 8.5, 16.25) > sunHour(h, 8.5, 16.25) || sunHour(h + 0.25, 8.5, 16.25) < 1).toBe(true)
    // no day or no night: the clock's own hour
    expect(sunHour(15, 12, 12)).toBe(15)
    expect(sunHour(15, 0, 24)).toBe(15)
  })
  it('keeps the sun within its sweep around the noon azimuth', () => {
    const azimuth = (hour: number) => {
      const { dir } = sampleLight(DEFAULT_LIGHT_KEYS, hour, 135, 38, undefined, 26, 60)
      return (Math.atan2(dir[0], dir[2]) * 180) / Math.PI
    }
    expect(azimuth(12)).toBeCloseTo(135)
    expect(azimuth(6)).toBeCloseTo(105)
    expect(azimuth(18)).toBeCloseTo(165)
    for (let h = 6; h <= 18; h += 0.5) {
      // the view looks from 45 degrees: the light stays 60 to 120 degrees off it, never behind the viewer
      expect(Math.abs(azimuth(h) - 45)).toBeGreaterThanOrEqual(60 - 1e-6)
      expect(Math.abs(azimuth(h) - 45)).toBeLessThanOrEqual(120 + 1e-6)
    }
  })
})
