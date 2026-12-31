import { describe, expect, it } from 'vitest'
import type { EyePose } from '../../../src/sdk'
import { restingEyes } from '../../../src/engine/render/skinFace'
import { playEyes, wander, type FaceAim } from '../../../src/plugins/faces/eyes'

const open = restingEyes
const aim = (o: Partial<FaceAim> = {}): FaceAim => ({
  ...{ expr: 'neutral', lookX: 0, lookY: 0, blink: 0, speaks: false, quiet: false, meets: false, talk: 0, round: 0, beat: 0 },
  ...o,
})
/** Every frame of `seconds` of it. */
function play(a: FaceAim, seconds: number, from = open()) {
  const held = { ...from }
  const frames: EyePose[] = []
  for (let t = 0; t < seconds; t += 1 / 60) {
    const pose = open()
    playEyes(pose, held, a, 1 / 60)
    frames.push(pose)
  }
  return { frames, last: frames[frames.length - 1]!, held }
}

describe('eyes of skinned characters', () => {
  it('are open at rest', () => {
    expect(play(aim(), 1).last.shut).toBeCloseTo(0)
  })

  it('are calm as a portrait is: the same small smile', () => {
    const { last } = play(aim(), 1)
    expect(restingEyes().curve).toBeGreaterThan(0.3)
    expect(last).toEqual(restingEyes())
  })

  it('close into arcs when happy, and open again after', () => {
    const { last, held } = play(aim({ expr: 'happy' }), 1)
    expect(last.shut).toBeCloseTo(1, 1)
    expect(last.smile).toBeCloseTo(1, 1)
    expect(play(aim(), 1, held).last.shut).toBeCloseTo(0, 1)
  })

  it('stay open when glad to see someone they look at: the mouth smiles', () => {
    const { last } = play(aim({ expr: 'happy', meets: true }), 1)
    expect(last.shut).toBeLessThan(0.15)
    expect(last.curve).toBeCloseTo(1, 1)
  })

  it('never jump between expressions', () => {
    const { frames } = play(aim({ expr: 'joy' }), 0.6)
    for (let i = 1; i < frames.length; i++) expect(Math.abs(frames[i]!.shut - frames[i - 1]!.shut)).toBeLessThan(0.2)
  })

  it('a blink brings the lid down, not up, and leaves a smile as it is', () => {
    const blinking = play(aim({ blink: 1 }), 0.05).last
    expect(blinking.shut).toBe(1)
    expect(blinking.smile).toBeLessThan(0.05)
    expect(play(aim({ expr: 'happy', blink: 1 }), 1).last.smile).toBeGreaterThan(0.9)
  })

  it('one eye winks', () => {
    const { last } = play(aim({ expr: 'wink' }), 1)
    expect(last.wink).toBeCloseTo(1, 1)
    expect(last.shut).toBeCloseTo(0, 1)
  })

  it('look where they are told, within the eye', () => {
    const { last } = play(aim({ expr: 'thinking', lookX: 1, lookY: 1 }), 1)
    expect(last.lookX).toBeCloseTo(1, 1)
    expect(last.lookX).toBeLessThanOrEqual(1)
  })

  it('stray for a moment and come back ahead', () => {
    const w = { x: 0, y: 0, next: 0 }
    const chances = [0.1, 0.9, 0.5, 0.5, 0.9, 0.5]
    const rand = () => chances.shift()!
    wander(w, 0.01, rand)
    expect(w.x).toBeCloseTo(0.6)
    wander(w, w.next, rand)
    expect([w.x, w.y]).toEqual([0, 0])
  })
})
