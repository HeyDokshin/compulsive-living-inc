/** Fewer pixels are for a GPU that does not keep up, not for frames that come late for another reason. */
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { SlowGpu } from '../../../src/engine/render/slowGpu'

const s = EngineConfigSchema.parse({}).render.slow

/** Plays `seconds` of frames `ms` apart, a weighed one keeping the GPU busy for `gpu` ms: after how many seconds it is told, if at all. */
function play(slow: SlowGpu, seconds: number, ms: number, gpu: number): number | null {
  for (let t = 0; t < seconds; t += ms / 1000) if (slow.frame(ms / 1000, s) && slow.weighed(gpu, s)) return t
  return null
}

describe('a GPU that does not keep up', () => {
  it('is found out within seconds, and told once', () => {
    const slow = new SlowGpu()
    const at = play(slow, 60, 33, 28)
    expect(at).toBeGreaterThan(s.settle)
    expect(at).toBeLessThan(15)
    expect(play(slow, 60, 33, 28)).toBeNull()
    // something else is drawn: asked anew
    slow.reset()
    expect(play(slow, 60, 33, 28)).not.toBeNull()
  })

  it('is found out however slow it is', () => {
    expect(play(new SlowGpu(), 60, 400, 380)).not.toBeNull()
  })

  it('is not taken for one while frames come in time', () => {
    expect(play(new SlowGpu(), 60, 16.7, 28)).toBeNull()
  })

  it('is not taken for one when a frame is light: energy saving, a screen of 30 frames, a busy page', () => {
    expect(play(new SlowGpu(), 60, 33.3, 9)).toBeNull()
  })

  it('is not judged by the first seconds, by hitches or by a heavy frame here and there', () => {
    const slow = new SlowGpu()
    expect(play(slow, s.settle - 1, 33, 40)).toBeNull()
    // (a long one now and then: something loads)
    for (let i = 0; i < 200; i++) expect(slow.frame(i % 10 ? 0.016 : 0.4, s) && slow.weighed(9, s)).toBe(false)
    let told = false
    let turn = 0
    for (let t = 0; t < 60; t += 0.033) if (slow.frame(0.033, s)) told ||= slow.weighed(++turn % s.times ? 30 : 5, s)
    expect(told).toBe(false)
  })
})
