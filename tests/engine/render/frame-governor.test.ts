import { describe, expect, it } from 'vitest'
import { FrameGovernor, type GovernorSettings } from '../../../src/engine/render/frameGovernor'

describe('frame governor', () => {
  const s: GovernorSettings = { targetFps: 50, minScale: 0.7, step: 0.1, interval: 1, headroom: 0.1, calmToRaise: 2, cooldown: 10, slowToDrop: 2, hitch: 0.25 }
  /** Feed `seconds` of frames of `dt`, return the verdicts that were not 'none'. */
  const run = (g: FrameGovernor, dt: number, seconds: number) => {
    const out: string[] = []
    for (let t = 0; t < seconds; t += dt) {
      const v = g.update(dt, s)
      if (v !== 'none') out.push(v)
    }
    return out
  }

  it('keeps full resolution while frames are on time', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 60, 10)).toEqual([])
    expect(g.scale).toBe(1)
  })

  it('steps down while late, then asks for a lower quality', () => {
    const g = new FrameGovernor()
    expect(run(g, 1 / 30, 3.2)).toEqual(['scale', 'scale', 'scale'])
    expect(g.scale).toBeCloseTo(0.7)
    expect(run(g, 1 / 30, 2)).toEqual(['drop'])
    expect(g.scale).toBe(1)
  })

  it('climbs back after a calm, but not straight into a scale that was too much', () => {
    const g = new FrameGovernor()
    run(g, 1 / 30, 1.02)
    expect(g.scale).toBeCloseTo(0.9)
    // calm: the failed scale (1) waits out its cooldown
    expect(run(g, 1 / 60, 5)).toEqual([])
    expect(run(g, 1 / 60, 8)).toEqual(['scale'])
    expect(g.scale).toBe(1)
  })

  it('ignores hitches and hidden tabs', () => {
    const g = new FrameGovernor()
    expect(run(g, 0.5, 20)).toEqual([])
    expect(g.scale).toBe(1)
  })
})
