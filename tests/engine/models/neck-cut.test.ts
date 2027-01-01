/** The head of one character on the body of another: nothing torn, no seam in any move, and no more to draw or to keep than there must be. */
import { BufferGeometry, Float32BufferAttribute, Object3D, Texture, Uint16BufferAttribute, Vector3, type MeshStandardMaterial } from 'three'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { cutNeck, overCollar, placeHead, type Neck } from '../../../src/engine/models/neckCut'
import { dyeUnder, rgbOf, toLab, type Dyer } from '../../../src/engine/models/skinDye'
import type { SkinnedLibrary, SkinnedLook } from '../../../src/engine/models/SkinnedLibrary'
import type { SkinnedAnim, Template } from '../../../src/engine/models/skinnedTypes'
import { disposeView } from '../../../src/engine/render/disposeView'
import type { OwnHead } from '../../../src/engine/render/ownHead'
import { cast } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { linings, seat, skinsOf, tears, triangles, worst } from '../../helpers/necks'
import { noPictures } from '../../helpers/models'

/** Lifted by more over the collar (the file's units), a jaw shows its flat underside and the neck in it (looked at from behind, in `sad` and in walking). */
const LIFT = 0.13
/** Where in its standing one is as a move begins is chance, and the measure goes up and down by so much with it: so near `LIFT` a pair may be let or not. */
const CHANCE = 0.004
/** So much of a skin may look up over the collar: a tuft of hair, no more. */
const TUFT = 0.005
/**
 * So much more than the dearest whole character may one of two cost: a cut has its inside, and a light head may have a light hood's
 * worth of hair. (The fur of two furry halves is a draw and a shell for each: two draws more than one whole one, counted by nobody here.)
 */
const DEARER = { full: 1.05, light: 1.3 }

type Skinned = NonNullable<ModelDef['skinned']>
const defs = new Map<string, Skinned & { neck: Neck }>()
for (const pack of ['player', 'villagers'])
  for (const m of repoJson5<{ id: string; skinned?: { neck?: unknown } }[]>(`content/${pack}/models.json5`))
    if (m.skinned?.neck) defs.set(m.id, ModelDefSchema.parse(m).skinned as Skinned & { neck: Neck })
const ids = [...defs.keys()]
const packOf = (id: string) => id.split(':')[0]
const neckOf = (id: string) => defs.get(id)!.neck
/** The others of its kind: people for people, animals for animals. */
const kinOf = (id: string) => ids.filter((other) => other !== id && packOf(other) === packOf(id))
/** What a library is made of, for a test to put something of its own there. */
interface Inside {
  models: { get(id: string): ModelDef }
  load(...of: unknown[]): Promise<Template>
}

const libs = {} as Record<'full' | 'light', SkinnedLibrary>
let files: typeof fetch
beforeAll(async () => {
  libs.full = (await cast(['player:boy'], false))[0]!.lib
  libs.light = (await cast(['player:boy'], true))[0]!.lib
  files = globalThis.fetch
}, 60_000)
// (what is stubbed goes after each test)
beforeEach(() => void vi.stubGlobal('fetch', files))

async function shown(id: string, look: SkinnedLook = {}, lib = libs.light): Promise<Object3D> {
  const view = lib.create(id, look)
  await vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
  view.updateMatrixWorld(true)
  return view
}
const parts = (view: Object3D) => {
  const skins = skinsOf(view)
  const head = skins.find((s) => s.name === 'head')
  return { head, body: skins.find((s) => s !== head)! }
}

describe('a cut', () => {
  it.each(['full', 'light'] as const)('leaves no hole and no skin twice at the neck, in the %s file', { timeout: 120_000 }, async (file) => {
    const torn: string[] = []
    for (const id of ids) {
      const whole = tears(skinsOf(await shown(id, {}, libs[file]))[0]!.geometry, neckOf(id))
      const [other] = defs.get(id)!.heads
      const body = tears(parts(await shown(id, { head: other }, libs[file])).body.geometry, neckOf(id))
      const wearer = ids.find((b) => defs.get(b)!.heads.includes(id))!
      const head = tears(parts(await shown(wearer, { head: id }, libs[file])).head!.geometry, neckOf(id))
      // (a few files have a slit or two of their own there; the neck under a head is open at its end)
      const end = Math.min(...head.open)
      const holes = head.open.filter((y) => y > end + 1e-3).length
      if (holes > whole.open.length || body.open.length > whole.open.length)
        torn.push(`${id}: ${holes} and ${body.open.length} holes, ${whole.open.length} in the file`)
      if (Math.max(head.crowded, body.crowded) > whole.crowded) torn.push(`${id}: skin twice, ${head.crowded} and ${body.crowded}`)
    }
    expect(torn).toEqual([])
  })
})

describe('the head of a cut', () => {
  it.each(['full', 'light'] as const)('leaves the lining of its own collar behind, in the %s file', { timeout: 120_000 }, async (file) => {
    const left: string[] = []
    for (const id of ids) {
      const wearer = ids.find((b) => defs.get(b)!.heads.includes(id))!
      const area = linings(parts(await shown(wearer, { head: id }, libs[file])).head!.geometry, neckOf(id))
      if (area > TUFT) left.push(`${id}: ${area.toFixed(4)}`)
    }
    expect(left).toEqual([])
  })

  it('has the end of its neck held by the chest, however it is bent', async () => {
    const view = await shown('player:maggie', { head: 'player:sailor' })
    const look = seat(view, neckOf('player:sailor'), neckOf('player:maggie'))
    const before = look()
    view.getObjectByName('spine005')!.rotation.x += 0.7
    const { lift, cover } = look()
    expect(lift).toBeGreaterThan(before.lift + 0.05)
    expect(cover).toBeCloseTo(before.cover, 2)
  })
})

describe('a small piece at the edge', () => {
  // two triangles a file may have there: the one held at the height 1 is the neck, its stained corner near the edge
  const neck: Neck = { z: 0, lining: 0, ring: Array.from({ length: 8 }, () => [0.2, 1, 0] as [number, number, number]) }
  const skin = (corners: Array<[number, number, number]>, bare: number[], bones = corners.map(() => 0)) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(corners.flat(), 3))
    g.setAttribute(
      'normal',
      new Float32BufferAttribute(
        corners.flatMap(() => [0, 0, 1]),
        3,
      ),
    )
    g.setAttribute(
      'uv',
      new Float32BufferAttribute(
        corners.flatMap((_, i) => [i / 100, 0]),
        2,
      ),
    )
    g.setAttribute('bare', new Float32BufferAttribute(bare, 1))
    g.setAttribute(
      'skinIndex',
      new Uint16BufferAttribute(
        bones.flatMap((bone) => [bone, 0, 0, 0]),
        4,
      ),
    )
    g.setAttribute(
      'skinWeight',
      new Float32BufferAttribute(
        corners.flatMap(() => [1, 0, 0, 0]),
        4,
      ),
    )
    g.setIndex(corners.map((_, i) => i))
    return g
  }
  const sheet: Array<[number, number, number]> = [
    [-0.1, 0.5, 0.2],
    [0.1, 0.5, 0.2],
    [0, 1.5, 0.2],
  ]

  it('that hangs loose, a whisker, goes whole with what most of it is on', () => {
    const whisker: Array<[number, number, number]> = [
      [0.3, 0.9, 0.3],
      [0.31, 1.1, 0.3],
      [0.3, 1.1, 0.3],
    ]
    const { head, body } = cutNeck(skin([...sheet, ...whisker], [1, 1, 1, 1, 1, 1]), neck, ['spine005'])
    const has = (g: BufferGeometry) =>
      Array.from({ length: g.attributes.position!.count }, (_, i) => g.attributes.position!.getX(i)).filter((x) => x > 0.25).length
    expect([has(head.geometry), has(body.geometry)]).toEqual([3, 0])
  })

  it('and moves as the head does, though a scarf holds its end in the file', () => {
    const whisker: Array<[number, number, number]> = [
      [0.3, 0.9, 0.3],
      [0.31, 1.1, 0.3],
      [0.3, 1.1, 0.3],
    ]
    const { geometry, bones } = cutNeck(skin([...sheet, ...whisker], [1, 1, 1, 1, 1, 1], [0, 0, 0, 1, 0, 0]), neck, ['spine005', 'spine003']).head
    const { position, skinIndex, uv } = geometry.attributes
    const own = Array.from({ length: position!.count }, (_, i) => i).filter((i) => position!.getX(i) > 0.25)
    expect(own.map((i) => bones[skinIndex!.getX(i)])).toEqual(['spine005', 'spine005', 'spine005'])
    expect(own.map((i) => position!.getY(i)).sort()).toEqual([0.9, 1.1, 1.1].map(Math.fround))
    expect(own.map((i) => Math.round(uv!.getX(i) * 100)).sort()).toEqual([3, 4, 5])
  })

  it('that grows from the cheek and hangs under the edge far from it is not cut: no neck is led on from a whisker', () => {
    const whisker: Array<[number, number, number]> = [
      [0, 1.5, 0.2],
      [0.5, 0.95, 0.2],
      [0.5, 0.94, 0.2],
    ]
    const { head, body } = cutNeck(skin([...sheet, ...whisker], [1, 1, 1, 1, 1, 1]), neck, ['spine005'])
    const far = (g: BufferGeometry) => Array.from({ length: g.attributes.position!.count }, (_, i) => i).filter((i) => g.attributes.position!.getX(i) > 0.35)
    expect(far(head.geometry).map((i) => head.geometry.attributes.normal!.getZ(i))).toEqual([1, 1])
    expect(far(body.geometry)).toEqual([])
  })

  it('at the very edge does not colour what is made under the jaw: there the picture is half the scarf’s', () => {
    // (its lower corner is hardly over the edge, at the picture's 0.05)
    const jaw: Array<[number, number, number]> = [
      [0.1, 0.9, 0.2],
      [-0.1, 0.9, 0.2],
      [0, 1.02, 0.2],
    ]
    const cheek: Array<[number, number, number]> = [
      [-0.1, 1.04, 0.2],
      [0.1, 1.04, 0.2],
      [0, 1.02, 0.2],
    ]
    const { head } = cutNeck(skin([...cheek, ...jaw], [1, 1, 1, 1, 1, 1]), neck, ['spine005'])
    const { uv, normal } = head.geometry.attributes
    const under = Array.from({ length: uv!.count }, (_, i) => i).filter((i) => normal!.getZ(i) !== 1)
    expect(under.length).toBeGreaterThan(0)
    for (const i of under) expect(uv!.getX(i)).toBeLessThan(0.025)
  })
})

describe('whose head goes on whose body', () => {
  it('is told by content just as it is measured, people with people and animals with animals', { timeout: 120_000 }, async () => {
    expect(ids.length).toBeGreaterThanOrEqual(12)
    // (here every body takes every head, or one that content does not let it have could not be measured)
    const { lib } = (await cast(['player:boy'], true))[0]!
    const inside = lib as unknown as Inside
    const get = inside.models.get.bind(inside.models)
    inside.models = {
      get: (id) => {
        const m = get(id)
        return defs.has(id) ? { ...m, skinned: { ...m.skinned!, heads: kinOf(id) } } : m
      },
    }
    for (const id of ids) {
      const clean: string[] = []
      const told = libs.light.headsFor(id)
      for (const head of kinOf(id)) {
        const view = await shown(id, { head }, lib)
        expect(parts(view).head, `${head} on ${id}`).toBeDefined()
        const { lift, cover } = worst(view, neckOf(head), neckOf(id))
        const near = cover > 0 && Math.abs(lift - LIFT) < CHANCE
        if (near ? told.includes(head) : lift < LIFT && cover > 0) clean.push(head)
        disposeView(view)
      }
      expect([...told].sort(), id).toEqual(clean.sort())
    }
  })

  it('the measure sees a head that floats', async () => {
    const [head, body] = ['player:maggie', 'player:boy']
    const view = await shown(body!, { head })
    const look = seat(view, neckOf(head!), neckOf(body!))
    expect(look().lift).toBeLessThan(LIFT)
    parts(view).head!.bindMatrix.elements[13]! += 0.3
    expect(look().cover).toBeLessThan(0)
    expect(look().lift).toBeGreaterThan(LIFT)
  })

  it('knows only characters there are', () => {
    expect(libs.light.headsFor('player:nobody')).toEqual([])
    expect(libs.light.headsFor('villagers:iya')).toEqual([])
  })

  it('a head there is not, one the body does not take, and its own: the body is whole', async () => {
    const whole = skinsOf(await shown('player:boy'))[0]!.geometry
    for (const head of ['player:nobody', 'villagers:iriska', 'player:boy']) {
      const skins = skinsOf(await shown('player:boy', { head }))
      expect(skins, head).toHaveLength(1)
      expect(skins[0]!.geometry, head).toBe(whole)
    }
  })
})

describe('one of two', () => {
  it.each(['full', 'light'] as const)(
    'is one draw more than a whole one, and hardly more triangles than the dearest, in the %s file',
    { timeout: 120_000 },
    async (file) => {
      const whole: number[] = []
      for (const id of ids) whole.push(triangles(await shown(id, {}, libs[file])))
      const most = Math.max(...whole) * DEARER[file]
      for (const id of ids)
        for (const head of defs.get(id)!.heads) {
          const view = await shown(id, { head }, libs[file])
          expect(skinsOf(view)).toHaveLength(2)
          expect(triangles(view), `${head} on ${id}`).toBeLessThan(most)
          disposeView(view)
        }
    },
  )

  it('has the hat and the glasses where the head wears them, the scarf and the bag where the body does', async () => {
    const worn = async (id: string, look: SkinnedLook) => {
      const things = new Map<string, Object3D>()
      const view = await shown(id, { ...look, part: (slot) => (things.set(slot, new Object3D()), things.get(slot)) })
      return { view, things, at: (slot: string) => things.get(slot)!.getWorldPosition(new Vector3()) }
    }
    const body = 'player:professor' // (no glasses go on him: he has his own)
    const [mixed, own, donor] = [await worn(body, { head: 'player:boy' }), await worn(body, {}), await worn('player:boy', {})]
    expect([...mixed.things.keys()].sort()).toEqual(['back', 'bag', 'ears', 'glasses', 'hat', 'neck', 'wrap'])
    expect([...own.things.keys()]).not.toContain('glasses')
    for (const slot of ['back', 'bag', 'neck', 'wrap']) expect(mixed.at(slot).distanceTo(own.at(slot)), slot).toBeLessThan(1e-4)
    // on the head they are where they are on its own body
    const from = (it: typeof mixed, slot: string) => it.at(slot).sub(it.at('hat')).length()
    for (const slot of ['ears', 'glasses']) expect(from(mixed, slot), slot).toBeCloseTo(from(donor, slot), 3)
    expect((await worn('player:maggie', { head: 'player:sailor' })).things.has('hat')).toBe(false)
  })

  it('has the ears and buns of the head, the hems of the body, and they swing', async () => {
    const view = await shown('player:maggie', { head: 'player:curly' })
    const { head, body } = parts(view)
    const swinging = head!.skeleton.bones.filter((b) => b.name.startsWith('head_'))
    expect(swinging).toHaveLength(defs.get('player:curly')!.soft!.filter((s) => s.bone === 'spine005').length * 2)
    const anim = view.userData.skinned as SkinnedAnim
    const before = swinging.map((b) => b.quaternion.clone())
    const hem = body.skeleton.bones.filter((b) => b.parent?.name === 'spine001' && !/^(spine|thigh|pelvis)/.test(b.name))
    const hems = hem.map((b) => b.quaternion.clone())
    for (let i = 0; i < 30; i++) {
      anim.gait(2, 4)
      anim.update(1 / 30)
    }
    expect(swinging.some((b, i) => b.quaternion.angleTo(before[i]!) > 0.01)).toBe(true)
    expect(hem.some((b, i) => b.quaternion.angleTo(hems[i]!) > 0.01)).toBe(true)
  })

  it('sees with the eyes of the head', async () => {
    const [mixed, own] = [await shown('player:maggie', { head: 'player:boy' }), await shown('player:maggie')]
    const [his, hers] = [mixed, own].map((view) => view.userData.head as OwnHead) as [OwnHead, OwnHead]
    expect(his.bone.name).toBe('spine005')
    const { head, body } = parts(mixed)
    const { left, right } = defs.get('player:boy')!.eyes!
    const eyes = new Vector3(0, (left[1] + right[1]) / 2, 0).applyMatrix4(head!.bindMatrix)
    const bone = body.skeleton.boneInverses[body.skeleton.bones.findIndex((b) => b.name === 'spine005')]!.clone().invert()
    expect(his.eyes).toBeCloseTo((eyes.y - bone.elements[13]!) * mixed.children[0]!.scale.y, 4)
    expect(Math.abs(his.eyes - hers.eyes)).toBeGreaterThan(1e-3)
    // (and all of it is hidden from there)
    expect(Math.min(...(head!.geometry.attributes.bare!.array as Float32Array))).toBe(1)
  })

  it('is one with all who look alike, and gives back what it took of both', async () => {
    const { lib } = (await cast(['player:boy'], true))[0]!
    // (its files have no pictures here: each skin gets one, and channels to be dyed by)
    const inside = lib as unknown as Inside
    const [load, get] = [inside.load.bind(lib), inside.models.get.bind(inside.models)]
    inside.models = {
      get: (id) => {
        const m = get(id)
        const surfaces = m.skinned?.surfaces?.map((s) => ({ ...s, dye: s.is === 'skin' ? 's' : 't' }) as const)
        return m.skinned ? { ...m, skinned: { ...m.skinned, surfaces } } : m
      },
    }
    inside.load = async (...of) => {
      const t = await load(...of)
      t.pictures = noPictures()
      for (const [source, coat] of t.coats!) {
        const map = ((source as MeshStandardMaterial).map = new Texture())
        const { make } = coat
        coat.make = (...by) => Object.assign(make(...by), { map })
      }
      return t
    }
    const made: Texture[] = []
    const gone: unknown[] = []
    lib.dyer = {
      ready: () => Promise.resolve(),
      dye: () => {
        const texture = new Texture()
        made.push(texture)
        return { texture, draw: () => {}, dispose: () => void gone.push(texture) }
      },
    } as Dyer
    const look: SkinnedLook = { head: 'player:sailor', dye: { palette: { t: '#335577' } } }
    const [one, other] = [await shown('player:maggie', look, lib), await shown('player:maggie', look, lib)]
    const kept = new Set([one, other].flatMap(skinsOf).map((s) => s.geometry))
    expect(kept.size).toBe(2)
    for (const g of kept) g.addEventListener('dispose', () => void gone.push(g))
    const pictures = (view: Object3D) => skinsOf(view).map((s) => (s.material as MeshStandardMaterial).map)
    expect(pictures(one)).toEqual(pictures(other))
    expect(new Set(pictures(one))).toEqual(new Set(made))
    expect(made).toHaveLength(2)
    disposeView(one)
    lib.tidy(9999)
    expect(gone).toEqual([])
    disposeView(other)
    lib.tidy(9999)
    expect(gone).toEqual(expect.arrayContaining([...kept, ...made]))
    expect(gone).toHaveLength(2 + made.length)
  })
})

describe('the neck', () => {
  // a collar half a block wide at the height 1, open upwards by 45 degrees at the back
  const neck: Neck = { z: 0.1, lining: 0, ring: Array.from({ length: 8 }, (_, i) => [0.5, 1, i === 4 ? 45 : 0] as [number, number, number]) }

  it('is parted by how high things are, and outside of it by the slope', () => {
    expect(overCollar(neck, 0, 1.2, 0.1)).toBeCloseTo(0.2)
    expect(overCollar(neck, 0, 0.9, 0.8)).toBeCloseTo(-0.1)
    // behind it, a hood higher than its edge is still under it
    expect(overCollar(neck, 0, 1.1, -0.6)).toBeLessThan(0)
    expect(overCollar(neck, 0, 1.4, -0.6)).toBeGreaterThan(0)
  })

  it('takes a head from collar to collar, in its own size', () => {
    const low: Neck = { z: -0.1, lining: 0, ring: neck.ring.map(([r, , s]) => [r, 0.8, s]) }
    const at = new Vector3(0, 1.5, 0.1).applyMatrix4(placeHead(neck, low, 2))
    expect(at.z).toBeCloseTo(-0.1)
    // (and let into it, no deeper than a jaw is high)
    expect(at.y).toBeLessThan(0.8 + 0.5 * 2)
    expect(at.y).toBeGreaterThan(0.8 + 0.5 * 2 - 0.1)
  })
})

describe('the hands under another’s head', () => {
  const head = defs.get('player:curly')!
  const apart = (a: string, b: string) => Math.hypot(...toLab(rgbOf(a)).map((v, i) => v - toLab(rgbOf(b))[i]!))

  it('are of its skin', () => {
    const skin = head.surfaces!.filter((s) => s.is === 'skin').map((s) => s.color)
    const { s } = dyeUnder(head, undefined).palette!
    expect(Math.min(...skin.map((c) => apart(c, s!)))).toBeLessThan(0.12)
  })

  it('of its fur, if it has any: the pink inside its ears is no colour for paws', () => {
    const [ear, fur] = [{ color: '#ff9a9a', is: 'skin' } as const, { color: '#d07020', is: 'fur' } as const]
    expect(dyeUnder({ ...head, surfaces: [ear, fur] }, undefined).palette).toBeUndefined()
    expect(apart(dyeUnder({ ...head, surfaces: [ear, { ...fur, dye: 's' }] }, undefined).palette!.s!, fur.color)).toBeLessThan(0.01)
  })

  it('unless they are dyed themselves; the rest of the dyes stays', () => {
    expect(dyeUnder(head, { palette: { s: '#112233', t: '#445566' } }).palette).toEqual({ s: '#112233', t: '#445566' })
    expect(dyeUnder(head, { palette: { t: '#445566' } }).palette).toMatchObject({ t: '#445566' })
  })
})
