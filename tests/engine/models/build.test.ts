/** Another height, a larger head, a stouter body, other eyes and brows than the file has: how far they go, and that nothing else changes. */
import { Vector3, type BufferGeometry, type Object3D, type SkinnedMesh } from 'three'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { BuildLimitsSchema, buildOf, limitsOf, ownFace } from '../../../src/engine/models/build'
import { ModelDefSchema } from '../../../src/engine/models/defs'
import type { SkinnedLibrary, SkinnedLook } from '../../../src/engine/models/SkinnedLibrary'
import { disposeView } from '../../../src/engine/render/disposeView'
import type { OwnHead } from '../../../src/engine/render/ownHead'
import { ModelSchema } from '../../../src/engine/types'
import { cast, deepInHead, EVERYONE, handInBody, handOf, type Actor } from '../../helpers/cast'
import { play } from '../../helpers/motion'
import { triangles } from '../../helpers/necks'

const LIMITS = BuildLimitsSchema.parse({})
/** Far over and far under every limit. */
const MOST = { height: 9, head: 9, girth: 9 }
const LEAST = { height: 0.01, head: 0.01, girth: 0.01 }

describe('what an entity says of its build', () => {
  it('is held within the limits, and is as made where it says nothing or nonsense', () => {
    expect(buildOf({}, LIMITS)).toEqual({ size: 1, height: 1, head: 1, girth: 1 })
    expect(buildOf({ build: MOST }, LIMITS)).toEqual({ size: LIMITS.height.most, height: LIMITS.height.most, head: LIMITS.head.most, girth: LIMITS.girth.most })
    expect(buildOf({ build: LEAST }, LIMITS)).toEqual({
      size: LIMITS.height.least,
      height: LIMITS.height.least,
      head: LIMITS.head.least,
      girth: LIMITS.girth.least,
    })
    expect(buildOf({ build: { height: NaN, head: Infinity, girth: 'x' as never } }, LIMITS)).toEqual({ size: 1, height: 1, head: 1, girth: 1 })
    // (its `scale` is another thing: a giant of a story is as large as it says)
    expect(buildOf({ scale: 2, build: { height: 1.1 } }, LIMITS).size).toBeCloseTo(2.2)
  })

  it('a model that cannot go as far has limits of its own, never wider than those of all', () => {
    const def = (girth?: object) => ModelDefSchema.parse({ id: 'a:b', skinned: { girth } }).skinned!
    expect(limitsOf(def(), LIMITS)).toBe(LIMITS)
    expect(limitsOf(def({ most: 1 }), LIMITS)).toEqual({ ...LIMITS, girth: { least: LIMITS.girth.least, most: 1 } })
    // (the game reads a model once more when somebody changes something of it)
    expect(ModelDefSchema.parse(ModelDefSchema.parse({ id: 'a:b', skinned: { girth: { most: 1 } } })).skinned!.girth).toEqual({ least: 0, most: 1 })
    expect(limitsOf(def({ least: 0.1, most: 9 }), LIMITS)).toEqual(LIMITS)
  })

  it('and what is spoilt in a save does not take the rest of the model with it', () => {
    const model = ModelSchema.parse({
      shape: 'skinned',
      ref: 'player:boy',
      build: { height: 'tall', head: 1.05 },
      marks: [{ id: 'core:heart', strength: 'much' }],
    })
    expect(model).toMatchObject({ shape: 'skinned', ref: 'player:boy', build: { head: 1.05 }, marks: [{ id: 'core:heart' }] })
    expect(ModelSchema.parse({ shape: 'skinned', ref: 'player:boy', build: 3, marks: 'all' })).toMatchObject({
      shape: 'skinned',
      ref: 'player:boy',
      build: undefined,
      marks: undefined,
    })
    // (a NaN is written to a save as null)
    expect(ModelSchema.parse({ shape: 'skinned', ref: 'player:boy', face: { eyes: null, browColor: null, browTilt: 0.5 } }).face).toStrictEqual({
      browTilt: 0.5,
    })
    expect(ModelSchema.parse({ marks: [{ id: 'core:heart' }, { id: null }, null, { id: 'core:star', color: 3 }] }).marks).toEqual([
      { id: 'core:heart' },
      { id: 'core:star' },
    ])
    expect(ModelSchema.parse({ shape: 'skinned', ref: 'player:boy', face: 'x' })).toMatchObject({ shape: 'skinned', ref: 'player:boy', face: undefined })
  })
})

describe('eyes and brows of one’s own', () => {
  const eyes = { left: [0.1, 1.3], right: [-0.1, 1.3], size: [0.04, 0.05], front: 0.05, lashes: 2 }
  const def = (more: object = {}) => ModelDefSchema.parse({ id: 'a:b', skinned: { eyes: { ...eyes, ...more } } }).skinned!

  it('nothing asked for: the very face of the model', () => {
    const own = def()
    expect(ownFace(own, undefined, LIMITS, '#000000')).toBe(own)
    expect(ownFace(own, {}, LIMITS, '#000000')).toEqual(own)
  })

  it('go no further than the limits, and nonsense is left out', () => {
    const wild = ownFace(def({ drawn: true, brow: { own: true } }), { eyes: 50, lashes: 99, browThick: 50, browArch: -9, browTilt: 9 }, LIMITS, '#604020').eyes!
    expect(wild.size[0]).toBeCloseTo(0.04 * LIMITS.eyes.most)
    expect(wild.lashes).toBe(4)
    expect(wild.brow).toMatchObject({ thick: LIMITS.browThick.most, arch: LIMITS.browArch.least, tilt: LIMITS.browTilt.most, color: '#604020' })
    const own = def({ drawn: true, brow: { own: true } })
    expect(ownFace(own, { eyes: 'big', lashes: NaN, browColor: 'red', browThick: true } as never, LIMITS, '#604020')).toEqual(own)
  })

  it('eyes painted in the picture keep their size', () => {
    expect(ownFace(def(), { eyes: 1.2 }, LIMITS, '#000000').eyes!.size).toEqual([0.04, 0.05])
  })
})

const actors = new Map<string, Actor>()
let lib: SkinnedLibrary
let files: typeof fetch
beforeAll(async () => {
  for (const a of await cast(['player:boy', 'villagers:gvozdik'], false)) actors.set(a.id, a)
  lib = actors.get('player:boy')!.lib
  files = globalThis.fetch
}, 60_000)
beforeEach(() => void vi.stubGlobal('fetch', files))
afterAll(() => void vi.unstubAllGlobals())

async function shown(id: string, look: SkinnedLook = {}): Promise<Object3D> {
  const view = lib.create(id, look)
  await vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
  view.updateMatrixWorld(true)
  return view
}
const skinOf = (view: Object3D): SkinnedMesh => {
  let skin: SkinnedMesh | undefined
  view.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && !skin && o.name !== 'head' && (skin = o as SkinnedMesh)))
  return skin!
}
const highOf = (view: Object3D, bone: string) => view.getObjectByName(bone)!.getWorldPosition(new Vector3()).y
const headIn = (view: Object3D) => view.userData.head as OwnHead
const passed = (seconds: number, view: Object3D) => {
  const anim = view.userData.skinned as Actor['anim']
  for (let i = 0; i < seconds * 60; i++) {
    anim.gait(1, 2.4)
    anim.update(1 / 60)
  }
  view.updateMatrixWorld(true)
}
const disposed = (g: BufferGeometry) => {
  let gone = 0
  g.addEventListener('dispose', () => void gone++)
  return () => gone
}

describe('a body', () => {
  it('that says nothing is drawn with the file’s own shape', async () => {
    const [plain, asked] = [await shown('player:boy'), await shown('player:boy', { build: { height: 1, head: 1, girth: 1 } })]
    expect(skinOf(asked).geometry).toBe(skinOf(plain).geometry)
    expect(asked.children[0]!.scale.x).toBe(plain.children[0]!.scale.x)
    for (const v of [plain, asked]) disposeView(v)
  })

  it('taller: all of it, its eyes and its steps with it', async () => {
    const [plain, tall] = [await shown('player:boy'), await shown('player:boy', { build: { height: 1.1 } })]
    const eyesOf = (view: Object3D) => headIn(view).eyes + highOf(view, 'spine005')
    expect(highOf(tall, 'handL') / highOf(plain, 'handL')).toBeCloseTo(1.1, 2)
    expect(headIn(tall).eyes / headIn(plain).eyes).toBeCloseTo(1.1, 5)
    expect(eyesOf(tall)).toBeGreaterThan(eyesOf(plain))
    const heights: number[] = []
    lib.eachEyes(({ height }) => heights.push(height))
    expect(Math.max(...heights) / Math.min(...heights)).toBeGreaterThan(1.09)
    for (const v of [plain, tall]) disposeView(v)
  })

  it('with a larger head keeps it through its clips, and nothing under the neck changes', async () => {
    const [plain, large] = [await shown('player:boy'), await shown('player:boy', { build: { head: 1.05 } })]
    for (const move of ['wave', 'chop']) {
      for (const v of [plain, large]) (v.userData.skinned as Actor['anim']).once(move)
      for (const v of [plain, large]) passed(0.4, v)
      expect(large.getObjectByName('spine005')!.scale.toArray()).toEqual([1.05, 1.05, 1.05])
      expect(large.getObjectByName('handR')!.scale.toArray()).toEqual(plain.getObjectByName('handR')!.scale.toArray())
    }
    expect(headIn(large).eyes / headIn(plain).eyes).toBeCloseTo(1.05, 5)
    for (const v of [plain, large]) disposeView(v)
  })

  it('stouter comes out at the belly; head, hands, knees and feet are where they were', async () => {
    const [plain, stout] = [await shown('player:boy'), await shown('player:boy', { build: { girth: 1.15 } })]
    const [was, now] = [plain, stout].map((v) => skinOf(v).geometry.attributes.position!)
    const { bones } = skinOf(plain).skeleton
    const { skinIndex, skinWeight } = skinOf(plain).geometry.attributes
    /** The furthest any of a bone's skin went: of what is nobody else's too, but for the trunk. */
    const moved: Record<string, number> = {}
    for (let i = 0; i < was!.count; i++) {
      const bone = bones[skinIndex!.getComponent(i, 0)]!.name
      if (skinWeight!.getComponent(i, 0) < (bone.startsWith('spine00') && bone !== 'spine005' ? 0.5 : 0.99)) continue
      const far = Math.hypot(now!.getX(i) - was!.getX(i), now!.getY(i) - was!.getY(i), now!.getZ(i) - was!.getZ(i))
      moved[bone] = Math.max(moved[bone] ?? 0, far)
    }
    expect(moved.spine001).toBeGreaterThan(0.02)
    for (const still of ['spine005', 'handL', 'handR', 'footL', 'footR', 'forearmL', 'forearmR']) expect(moved[still], still).toBe(0)
    for (const v of [plain, stout]) disposeView(v)
  })

  it('two as stout share one shape, on another’s head too, and it is freed after the last of them', async () => {
    const heads = lib.headsFor('player:boy')
    expect(heads.length).toBeGreaterThan(0)
    for (const head of [undefined, heads[0]]) {
      const look = { head, build: { girth: 1.1 } }
      const [one, two] = [await shown('player:boy', look), await shown('player:boy', look)]
      const shape = skinOf(one).geometry
      expect(skinOf(two).geometry).toBe(shape)
      expect(shape).not.toBe(skinOf(await shown('player:boy', { head })).geometry)
      const gone = disposed(shape)
      disposeView(one)
      lib.tidy(1e5)
      expect(gone()).toBe(0)
      disposeView(two)
      lib.tidy(1e5)
      expect(gone()).toBe(1)
    }
  }, 30_000)

  it('costs no more to draw, its fur with it', async () => {
    const [plain, stout] = [await shown('villagers:gvozdik'), await shown('villagers:gvozdik', { build: MOST })]
    expect(triangles(stout)).toBe(triangles(plain))
    for (const v of [plain, stout]) disposeView(v)
  })

  it('sits on the seat however long its legs are', async () => {
    const hips = async (look: SkinnedLook) => {
      const view = await shown('player:boy', look)
      const anim = view.userData.skinned as Actor['anim']
      for (let i = 0; i < 90; i++) {
        anim.loop('seated')
        anim.update(1 / 60)
      }
      view.updateMatrixWorld(true)
      const high = highOf(view, 'spine')
      disposeView(view)
      return high
    }
    const made = await hips({})
    expect(Math.abs((await hips({ build: MOST })) - made)).toBeLessThan(0.02)
    expect(Math.abs((await hips({ build: LEAST })) - made)).toBeLessThan(0.02)
    // (a neighbour whose `scale` is its own sits as it always did)
    expect((await hips({ scale: 0.9 })) / made).toBeCloseTo(0.9, 1)
  })

  it('says how high its hips are as it sits, whatever its legs, for whoever puts it on a seat', async () => {
    const seatOf = async (look: SkinnedLook) => {
      const view = await shown('player:boy', look)
      const { seat } = view.userData.skinned as Actor['anim']
      const standing = highOf(view, 'spine')
      disposeView(view)
      return { seat, standing }
    }
    const [made, tall] = [await seatOf({}), await seatOf({ build: MOST })]
    expect(made.seat).toBeCloseTo(made.standing, 2)
    expect(tall.seat).toBeCloseTo(made.seat, 5)
    expect(tall.standing).toBeGreaterThan(made.standing * 1.1)
  })

  it('bound while its view still grows in (its file was there already), it sits as high as any other', async () => {
    const sitting = async (build: SkinnedLook['build'], grown: number) => {
      const view = lib.create('player:boy', { build })
      view.scale.setScalar(grown)
      await vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
      const anim = view.userData.skinned as Actor['anim']
      view.scale.setScalar(1)
      for (let i = 0; i < 90; i++) {
        anim.loop('seated')
        anim.update(1 / 60)
      }
      view.updateMatrixWorld(true)
      const hips = highOf(view, 'spine')
      disposeView(view)
      return { seat: anim.seat, hips }
    }
    for (const build of [undefined, MOST]) {
      const [whole, small] = [await sitting(build, 1), await sitting(build, 0.2)]
      expect(small.seat).toBeCloseTo(whole.seat, 5)
      expect(small.hips).toBeCloseTo(whole.hips, 2)
    }
  })
})

describe('at the ends of the limits', () => {
  /** As in `clipping.test.ts`: a sleeve's brush on the trunk, and on the head (the moves are fitted to the larger one). */
  const DEEP = 0.065
  const HEAD = 0.03

  it('no hand goes into a stout body or a large head', { timeout: 120_000 }, async () => {
    const found: [string, number][] = []
    for (const a of await cast(EVERYONE, true, 1, {}, { build: { head: 9, girth: 9 } })) {
      let deep = 0
      const watch = (seconds: number) => {
        for (let t = 0; t < seconds; t += 0.1) {
          a.play(0.1)
          deep = Math.max(deep, handInBody(a, 'R'), handInBody(a, 'L'))
        }
      }
      a.anim.gait(0)
      watch(0.5)
      a.anim.gait(1, 2.4)
      watch(1.1)
      a.anim.gait(1.375, 3.3)
      watch(0.8)
      found.push([`${a.id}: body`, deep / DEEP])
      a.anim.gait(0)
      a.play(0.6)
      for (const move of ['wave', 'cheer', 'clap', 'chop', 'wipe', 'scratch']) {
        a.anim.once(move)
        let most = 0
        for (let i = 0; i < (a.anim.seconds(move)! + 0.2) * 20; i++) {
          a.play(0.05)
          most = Math.max(most, deepInHead(a, [...handOf(a, 'R'), ...handOf(a, 'L')]))
        }
        found.push([`${a.id}: ${move}`, most / HEAD])
        a.play(0.4)
      }
      a.anim.dispose()
    }
    expect(found.filter(([, share]) => share >= 1)).toEqual([])
  })

  it.each([
    ['tallest', MOST],
    ['shortest', LEAST],
  ] as const)('the %s walks on the flat and up the stairs without sliding or a snap of the knees', { timeout: 60_000 }, async (_name, build) => {
    const RISE = 0.6
    const stairs = (_x: number, z: number) => Math.min(5 * RISE, Math.max(0, Math.floor(z * 3 + 1) / 3) * RISE)
    for (const [ground, pace, up] of [
      [() => 0, 2.4, 0],
      [stairs, 1.4, RISE],
    ] as const)
      for (const a of await cast(['player:boy', 'villagers:bublik'], false, 1, {}, { build })) {
        a.view.position.z = -0.5
        play(a, 0.9, 1 / 60, () => a.anim.gait(0), ground)
        let v = 0
        const m = play(
          a,
          3,
          1 / 60,
          (_time, dt) => {
            v += (pace - v) * Math.min(1, dt * 6)
            const z = (a.view.position.z += v * dt)
            a.view.position.y = Math.max(0, Math.min(5, z)) * up
            a.anim.gait(v / 2.4, v)
          },
          ground,
        )
        expect(m.step.value, `${a.id}: ${m.step.bone} at ${m.step.at.toFixed(2)} s`).toBeLessThan(0.9)
        expect(m.slip, `${a.id}: a planted sole crept`).toBeLessThan(0.04)
        a.anim.dispose()
      }
  })
})
