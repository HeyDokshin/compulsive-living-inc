/** Snow and water on skinned characters: how they gather and go, for each by itself. */
import { Group, Vector2 } from 'three'
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createSkinFace } from '../../../src/engine/render/skinFace'
import { stepWorn, WornWeather, type Worn } from '../../../src/engine/render/wornWeather'
import type { Entity } from '../../../src/engine/types'

const pace = EngineConfigSchema.parse({}).render.characters.wornPace
const CLEAR = { snowing: 0, raining: 0, covered: false, indoors: false }
const SNOW = { ...CLEAR, snowing: 1 }
const RAIN = { ...CLEAR, raining: 1 }
const DT = 1 / 30
const after = (w: Worn, seconds: number, sky: typeof CLEAR) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) stepWorn(w, DT, sky, pace)
  return w
}
const dry = (): Worn => ({ snow: 0, wet: 0 })

describe('what the weather leaves on a character', () => {
  it('takes the seconds it is told to', () => {
    expect(pace).toEqual({ snowOn: 40, snowOff: 15, wetOn: 10, dry: 45, indoors: 6, melted: 0.6 })
  })

  it('gathers in the snow and is gone after it', () => {
    const w = after(dry(), 20, SNOW)
    expect(w.snow).toBeCloseTo(0.5, 1)
    expect(after(w, 20.1, SNOW).snow).toBe(1)
    expect(after(w, 7.5, CLEAR).snow).toBeCloseTo(0.5, 1)
    expect(after(w, 7.6, CLEAR).snow).toBe(0)
  })

  it('goes once the last flakes are too few to see (a weather fades out for ever)', () => {
    expect(after({ snow: 1, wet: 0 }, 15.1, { ...CLEAR, snowing: 0.01 }).snow).toBe(0)
  })

  it('is soaked by rain, as far as it rains, and dries', () => {
    expect(after(dry(), 10.1, RAIN).wet).toBe(1)
    expect(after(dry(), 60, { ...CLEAR, raining: 0.4 }).wet).toBeCloseTo(0.4, 5)
    expect(after({ snow: 0, wet: 1 }, 45.1, CLEAR).wet).toBe(0)
  })

  it('gathers nothing under a roof, and melts indoors', () => {
    expect(after(dry(), 40, { snowing: 1, raining: 1, covered: true, indoors: false })).toEqual(dry())
    const w = after({ snow: 1, wet: 0 }, 3, { ...SNOW, indoors: true })
    expect(w.snow).toBeCloseTo(0.5, 1)
    expect(w.wet).toBeGreaterThan(0.1)
    expect(after(w, 3.1, { ...SNOW, indoors: true }).snow).toBe(0)
    // (as much of it stays as water as the knob says)
    const [none, all] = [0, 1].map((melted) => {
      const one = { snow: 1, wet: 0 }
      stepWorn(one, 3, { ...SNOW, indoors: true }, { ...pace, dry: 600, melted })
      return one.wet
    })
    expect(none).toBe(0)
    expect(all).toBeCloseTo(0.5, 1)
  })

  it('starts over outside', () => {
    const w = after(after({ snow: 1, wet: 0 }, 8, { ...CLEAR, indoors: true }), 4, SNOW)
    expect(w.snow).toBeCloseTo(0.1, 1)
    expect(after(w, 36.1, SNOW).snow).toBe(1)
  })
})

describe('on the characters of the island', () => {
  const stage = (roof = 0) => {
    const uniforms = createSceneUniforms()
    const worn = new WornWeather(uniforms.weather)
    worn.pace = pace
    const world = { height: 12, get: (_x: number, y: number) => (roof && y === roof ? 1 : 0) }
    const figure = () => {
      const view = new Group()
      const at = (view.userData.worn = new Vector2())
      return { e: {} as Entity, view, at }
    }
    const play = (f: ReturnType<typeof figure>, seconds: number, y = 4) => {
      for (let i = 0; i < Math.round(seconds / DT); i++) worn.step(f.e, f.view, 2.5, y, 2.5, DT, world, i % 15 === 0)
      return f.at
    }
    return { worn, uniforms, figure, play }
  }

  it('each gathers its own, and keeps it in a new view (new clothes)', () => {
    const { worn, figure, play } = stage()
    worn.under(true, 1, 0)
    const [a, b] = [figure(), figure()]
    play(a, 20)
    expect(play(b, 4).x).toBeCloseTo(0.1, 1)
    a.view = figure().view
    a.at = a.view.userData.worn as Vector2
    expect(play(a, DT).x).toBeCloseTo(0.5, 1)
  })

  it('a block over the head keeps it off, one at the chest or below does not', () => {
    for (const [roof, snowy] of [
      [8, false],
      [6, false],
      [4, true],
      [3, true],
    ] as const) {
      const { worn, figure, play } = stage(roof)
      worn.under(true, 1, 0)
      expect(play(figure(), 10).x > 0, `block at ${roof}`).toBe(snowy)
    }
  })

  it('under a roof of glass nothing falls', () => {
    const { worn, uniforms, figure, play } = stage()
    uniforms.weather.uDryPlace.value.set(0, 0, 5, 5)
    uniforms.weather.uDryTop.value = 9
    worn.under(true, 1, 1)
    expect(play(figure(), 10).toArray()).toEqual([0, 0])
  })

  it('goes in snowy, comes out clean and gathers again', () => {
    const { worn, figure, play } = stage()
    const hero = figure()
    worn.under(true, 1, 0)
    expect(play(hero, 41).x).toBe(1)
    worn.under(false, 0, 0)
    expect(play(hero, 7).x).toBe(0)
    worn.under(true, 1, 0)
    expect(play(hero, 1).x).toBeLessThan(0.05)
    expect(play(hero, 40).x).toBe(1)
  })

  it('switched off it shows none', () => {
    const { worn, figure, play } = stage()
    worn.under(true, 1, 1)
    worn.share = 0
    expect(play(figure(), 20).toArray()).toEqual([0, 0])
  })

  it('is dry in a portrait', () => {
    const { uniforms } = createSkinFace(ModelDefSchema.parse({ id: 'a:b', skinned: {} }).skinned!)
    expect(uniforms.uWorn.value.toArray()).toEqual([0, 0])
  })
})
