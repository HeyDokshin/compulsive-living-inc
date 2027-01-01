/** The shade under the feet of skinned characters, and the soft round one under everybody. */
import { Euler, Group, Matrix4, Scene, Vector3, type InstancedMesh, type Object3D } from 'three'
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Entities } from '../../../src/engine/ecs/Entities'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { EventBus } from '../../../src/engine/events/EventBus'
import { Hooks } from '../../../src/engine/events/Hooks'
import type { FootSpot } from '../../../src/engine/models/footPlacement'
import { ModelDefSchema, RigDefSchema } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import { Registry } from '../../../src/engine/registry/Registry'
import { EntityRenderer } from '../../../src/engine/render/EntityRenderer'
import { footShade, sunShare } from '../../../src/engine/render/footShade'
import { DEFAULT_LIGHT_KEYS } from '../../../src/engine/render/lightKeys'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { cast, EVERYONE } from '../../helpers/cast'

afterEach(() => vi.unstubAllGlobals())

describe('the soles of real files', () => {
  it('are found under the skin of the feet, standing', async () => {
    for (const a of await cast(['player:boy', 'villagers:kolyuchka', 'events:pip'])) {
      a.anim.gait(0)
      for (let i = 0; i < 60; i++) a.anim.update(1 / 60, () => 0)
      a.view.updateMatrixWorld(true)
      a.anim.soles!.forEach((sole, i) => {
        const side = 'LR'[i]!
        const skin = a.points((bone) => bone === `foot${side}` || bone === `toe${side}`).filter((p) => p.y < 0.05)
        const along = skin.map((p) => (p.x - sole.x) * Math.sin(sole.yaw) + (p.z - sole.z) * Math.cos(sole.yaw))
        const across = skin.map((p) => (p.x - sole.x) * Math.cos(sole.yaw) - (p.z - sole.z) * Math.sin(sole.yaw))
        for (const reach of [along, across]) expect(Math.abs(Math.max(...reach) + Math.min(...reach)), `${a.id} ${side}`).toBeLessThan(sole.length / 3)
        expect(sole.press).toBe(1)
      })
    }
  })
})

describe('how dark it is under a foot', () => {
  const { footShadeSun: TAKES } = EngineConfigSchema.parse({}).render.characters
  it('is as dark as told under one with the weight on it, and lighter as that goes or the foot rises', () => {
    expect(footShade(1, 0, 0, 0.35, TAKES)).toBeCloseTo(0.35)
    expect(footShade(0.5, 0, 0, 0.35, TAKES)).toBeLessThan(0.35)
    expect(footShade(1, 0.1, 0, 0.35, TAKES)).toBeLessThan(0.35)
    expect(footShade(0, 0, 0, 0.35, TAKES)).toBe(0)
    expect(footShade(1, 1, 0, 0.35, TAKES)).toBe(0)
    expect(footShade(1, 0, 0, 0, TAKES)).toBe(0)
  })

  it('is darker without the sun than in it, where the real shadow is', () => {
    expect(footShade(1, 0, 1, 0.35, TAKES)).toBeLessThan(footShade(1, 0, 0.5, 0.35, TAKES))
    expect(footShade(1, 0, 0.5, 0.35, TAKES)).toBeLessThan(footShade(1, 0, 0, 0.35, TAKES))
    expect(footShade(1, 0, 1, 0.35, TAKES)).toBeGreaterThan(0)
  })

  it('takes the noon for sunny and the moon for none', () => {
    const at = (hour: number) => sunShare(DEFAULT_LIGHT_KEYS.find((k) => k.t === hour)!.sunIntensity)
    expect(at(12)).toBe(1)
    expect(at(0)).toBe(0)
  })
})

const RADIUS = 0.38
const OPACITY = 0.34
const KNOBS = { strength: 0.35, sunTakes: 0.3, round: 0.4 }
const spot = (x: number, more: Partial<FootSpot> = {}): FootSpot => ({ x, y: 0, z: 0, yaw: 0, pitch: 0, length: 0.3, press: 1, height: 0, ...more })

/** One figure on flat ground in the real renderer; the soft shadows it drew, one after another. */
function stage(skinned?: { soles: readonly [FootSpot, FootSpot] | null }) {
  const ctx2d = { createRadialGradient: () => ({ addColorStop: () => undefined }), fillRect: () => undefined }
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ctx2d }) })
  const library = new ModelLibrary(createSceneUniforms(), new Registry('models', ModelDefSchema), new Registry('rigs', RigDefSchema))
  const entities = new Entities(new Registry('prefabs') as never, new EventBus() as never, new Hooks() as never)
  const scene = new Scene()
  const renderer = new EntityRenderer(library.uniforms, scene, entities, library, { get: () => 0, surfaceY: () => 0 } as never)
  const view = new Group()
  if (skinned) view.userData.skinned = { ...skinned, update: () => undefined }
  entities.world.add({
    transform: { x: 0, y: 0, z: 0, rotY: 0 },
    model: { shape: 'box', size: [1, 1, 1] },
    biped: { speed: 0 },
    blobShadow: { radius: RADIUS, opacity: OPACITY },
    view,
  } as never)
  const shades = () => {
    renderer.render({ dt: 1 / 60, alpha: 1 } as never)
    const drawn: Object3D[] = []
    scene.traverse((o) => void ((o as InstancedMesh).geometry?.getAttribute?.('aAlpha') && drawn.push(o)))
    expect(drawn.length, 'one draw call for all of them').toBe(1)
    const mesh = drawn[0] as InstancedMesh
    const alpha = mesh.geometry.getAttribute('aAlpha')
    return Array.from({ length: mesh.count }, (_, i) => {
      const m = new Matrix4()
      mesh.getMatrixAt(i, m)
      // (a foot is told from a round one by its sign)
      return { foot: alpha.getX(i) < 0, alpha: Math.abs(alpha.getX(i)), at: new Vector3().setFromMatrixPosition(m), m }
    })
  }
  return { renderer, shades }
}

describe('the feet of everyone, on their way', () => {
  it('press the ground in turn, one as much as the other, also at an easy pace', { timeout: 60_000 }, async () => {
    for (const a of await cast(EVERYONE))
      for (const pace of [0.8, 1.4]) {
        const press = [0, 0]
        for (let i = 0; i < 480; i++) {
          a.view.position.z += pace / 60
          a.anim.gait(pace / 1.9, pace)
          a.anim.update(1 / 60, () => 0)
          if (i >= 120) a.anim.soles!.forEach((sole, side) => (press[side]! += sole.press / 360))
        }
        for (const p of press) expect(p, `${a.id} at ${pace}: ${press}`).toBeGreaterThan(0.45)
      }
  })
})

describe('the shades under a figure', () => {
  it('are the one round one for a figure of voxels', () => {
    const [one, ...more] = stage().shades()
    expect(more).toEqual([])
    expect(one!.foot).toBe(false)
    expect(one!.alpha).toBeCloseTo(OPACITY)
  })

  it('are one under each foot and a faint round one for a skinned one', () => {
    const { renderer, shades } = stage({ soles: [spot(-0.1), spot(0.1, { y: 0.5 })] })
    Object.assign(renderer.feet, KNOBS)
    const all = shades()
    const feet = all.filter((s) => s.foot)
    const round = all.filter((s) => !s.foot)
    expect(feet.map((s) => s.at.x)).toEqual([expect.closeTo(-0.1), expect.closeTo(0.1)])
    expect(feet[1]!.at.y - feet[0]!.at.y).toBeCloseTo(0.5)
    for (const f of feet) expect(f.alpha).toBeCloseTo(0.35)
    expect(round.length).toBe(1)
    expect(round[0]!.alpha).toBeCloseTo(OPACITY * 0.4)
    renderer.feet.sun = 1
    for (const f of shades().filter((s) => s.foot)) expect(f.alpha).toBeLessThan(0.3)
  })

  it('are the round one again far off, the more of it the less the feet press, and with the knob at 0', () => {
    expect(
      stage({ soles: null })
        .shades()
        .map((s) => [s.foot, s.alpha]),
    ).toEqual([[false, expect.closeTo(OPACITY)]])
    const half = stage({ soles: [spot(-0.1, { press: 0 }), spot(0.1)] })
    Object.assign(half.renderer.feet, KNOBS)
    const round = (s: ReturnType<typeof stage>) => s.shades().find((one) => !one.foot)!.alpha
    expect(round(half)).toBeCloseTo(OPACITY * 0.7)
    const sits = stage({ soles: [spot(-0.1, { press: 0 }), spot(0.1, { press: 0 })] })
    Object.assign(sits.renderer.feet, KNOBS)
    expect(sits.shades().map((s) => s.alpha)).toEqual([expect.closeTo(OPACITY)])
    const off = stage({ soles: [spot(-0.1), spot(0.1)] })
    off.renderer.feet.strength = 0
    expect(off.shades().map((s) => s.alpha)).toEqual([expect.closeTo(OPACITY)])
  })

  it('make the ground under someone darker than the round one alone does, at noon as at night, standing and in every step', () => {
    /** How dark the soft spot of `makeBlobTexture` is so far from its middle (0…1). */
    const spotAt = (r: number) => {
      const stops = [
        [0, 1],
        [0.48, 0.68],
        [0.8, 0.18],
        [1, 0],
      ] as const
      const i = stops.findIndex(([to]) => r < to)
      if (i < 0) return 0
      const [[a, dark], [b, light]] = [stops[i - 1]!, stops[i]!]
      return dark + ((light - dark) * (r - a)) / (b - a)
    }
    const WIDE = Number(readFileSync(new URL('../../../src/engine/render/Batches.ts', import.meta.url), 'utf8').match(/const FOOT_WIDE = ([\d.]+)/)![1])
    /** What is left of the light at (x, z) under those shades. */
    const light = (all: ReturnType<ReturnType<typeof stage>['shades']>, x: number, z: number) =>
      all.reduce((left, s) => {
        const size = new Vector3().setFromMatrixColumn(s.m, 0).length() / 2
        return left * (1 - s.alpha * spotAt(Math.hypot((x - s.at.x) / (s.foot ? WIDE : 1), z - s.at.z) / size))
      }, 1)
    const alone = stage().shades()
    for (const sun of [0, 0.5, 1])
      for (const [one, other] of [
        [spot(-0.1), spot(0.1)],
        [spot(-0.1), spot(0.1, { press: 0, height: 0.1, z: -0.2 })],
        [spot(-0.1, { press: 0.5, z: 0.2 }), spot(0.1, { press: 0.5, z: -0.2 })],
      ] as const) {
        const { renderer, shades } = stage({ soles: [one, other] })
        Object.assign(renderer.feet, KNOBS)
        renderer.feet.sun = sun
        const drawn = shades()
        const sum = (all: typeof drawn) => {
          let dark = 0
          for (let x = -1; x <= 1; x += 0.05) for (let z = -1; z <= 1; z += 0.05) dark += 1 - light(all, x, z)
          return dark
        }
        expect(light(drawn, 0, 0), `between the feet, sun ${sun}`).toBeLessThan(light(alone, 0, 0))
        expect(light(drawn, -0.1, one.z), `under a foot, sun ${sun}`).toBeLessThan(light(alone, -0.1, one.z) - 0.04)
        expect(sum(drawn), `all of it, sun ${sun}`).toBeGreaterThan(sum(alone))
      }
  })

  it('lie on the snow, not under it with the feet that sink in', () => {
    const { renderer, shades } = stage({ soles: [spot(-0.1, { y: 0.25 }), spot(0.1, { y: 0.25 })] })
    Object.assign(renderer.feet, KNOBS)
    renderer.lift = () => 0.3
    renderer.stand = () => 0.25
    for (const s of shades()) expect(s.at.y).toBeCloseTo(0.325)
  })

  it('lie along the foot on the slope under it', () => {
    const { renderer, shades } = stage({ soles: [spot(0, { yaw: 0.7, pitch: 0.3 }), spot(1, { press: 0 })] })
    Object.assign(renderer.feet, KNOBS)
    const [foot] = shades().filter((s) => s.foot)
    const ahead = new Vector3(0, 0, 1).transformDirection(foot!.m)
    const want = new Vector3(0, 0, 1).applyEuler(new Euler(-0.3, 0.7, 0, 'YXZ'))
    expect(ahead.distanceTo(want)).toBeLessThan(1e-4)
  })
})
