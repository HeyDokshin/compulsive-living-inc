/** What is drawn on faces: that it lies on the cheeks of whoever has it, and that nonsense in a save draws nothing. */
import { EllipseCurve, Texture, type MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BuildLimitsSchema, faceAllows, ownFace } from '../../../src/engine/models/build'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { depthIn, MARK_TILE, MarkDefSchema, tileOf, type MarkDef } from '../../../src/engine/models/markDefs'
import { bareColors, faceOf, LIGHTER, markKey, marksOn, MOST_LAID, MOST_MARKS, standOut } from '../../../src/engine/models/marks'
import { dyeRules, rgbOf, toLab } from '../../../src/engine/models/skinDye'
import type { SkinnedLook } from '../../../src/engine/models/SkinnedLibrary'
import type { Template } from '../../../src/engine/models/skinnedTypes'
import { disposeView } from '../../../src/engine/render/disposeView'
import { noPictures } from '../../helpers/models'
import { cast, EVERYONE } from '../../helpers/cast'
import { repoJson5 } from '../../helpers/content'
import { skinsOf } from '../../helpers/necks'

type Skinned = NonNullable<ModelDef['skinned']>
const marks = new Map<string, MarkDef>(repoJson5<{ id: string }[]>('content/core/marks.json5').map((m) => [m.id, MarkDefSchema.parse(m)]))
const get = (id: string) => marks.get(id)
const faces = new Map<string, Skinned>()
for (const pack of new Set(EVERYONE.map((id) => id.split(':')[0]!)))
  for (const m of repoJson5<{ id: string; skinned?: unknown }[]>(`content/${pack}/models.json5`))
    if (m.skinned) faces.set(m.id, ModelDefSchema.parse(m).skinned!)

describe('a shape', () => {
  it('knows how deep in it a point is: in a dot, a stroke that thins out and a patch', () => {
    const { shape } = MarkDefSchema.parse({ id: 'a:b', color: '#000000', shape: [{ dot: [1, 0], r: [0.5, 0.5] }] })
    expect(depthIn(shape, 1.2, 0)).toBeCloseTo(0.3)
    expect(depthIn(shape, 2, 0)).toBeCloseTo(-0.5)
    const line = MarkDefSchema.parse({ id: 'a:b', color: '#000000', shape: [{ line: [[0, 0], [1, 0]], wide: [0.2, 0] }] }).shape // prettier-ignore
    expect([depthIn(line, 0, 0), depthIn(line, 0.5, 0), depthIn(line, 1, 0)].map((d) => +d.toFixed(3))).toEqual([0.2, 0.1, 0])
    const area = MarkDefSchema.parse({ id: 'a:b', color: '#000000', shape: [{ area: [[0, 0], [1, 0], [1, 1], [0, 1]] }] }).shape // prettier-ignore
    expect(depthIn(area, 0.5, 0.5)).toBeCloseTo(0.5)
    expect(depthIn(area, 1.25, 0.5)).toBeCloseTo(-0.25)
  })

  it('is whole in its sheet: dark all round its edge, light inside', () => {
    for (const mark of marks.values()) {
      const { pixels } = tileOf(mark)
      let [edge, most] = [0, 0]
      pixels.forEach((v, i) => {
        const [x, y] = [i % MARK_TILE, Math.floor(i / MARK_TILE)]
        if (x === 0 || y === 0 || x === MARK_TILE - 1 || y === MARK_TILE - 1) edge = Math.max(edge, v)
        most = Math.max(most, v)
      })
      expect(edge, mark.id).toBeLessThan(127)
      expect(most, mark.id).toBeGreaterThan(130)
    }
  })
})

describe('marks on a face', () => {
  const on = (def: Skinned, ...list: Array<Parameters<typeof marksOn>[1]['marks'] extends readonly (infer M)[] | undefined ? M : never>) =>
    marksOn(def, { marks: list }, get)

  it('lie on the cheeks of everybody: beside the mouth, under the eyes', () => {
    expect(faces.size).toBeGreaterThan(25)
    for (const [id, def] of faces) {
      const { eyes, mouth } = def
      const [heart] = on(def, { id: 'core:heart' })
      const [x, y] = heart!.at
      expect(y, id).toBeLessThan(eyes!.left[1])
      expect(x, id).toBeGreaterThan((mouth?.at[0] ?? 0) + (mouth?.wide ?? 0))
      expect(y, id).toBeGreaterThan((mouth?.at[1] ?? -Infinity) - 0.05)
    }
  })

  it('do not run into anybody’s eyes', () => {
    const found: string[] = []
    for (const [id, def] of faces)
      for (const mark of marks.values()) {
        const { eyes } = def
        const face = faceOf(def)!
        // (a blush fades out there, or takes the one in the picture away: the eyes are drawn over it)
        if (mark.soft > 0.1) continue
        for (const { x, y } of new EllipseCurve(...eyes!.left, ...eyes!.size).getPoints(48)) {
          const [left, up] = [(x - face.cheek[0]) / face.unit - mark.at[0], (y - face.cheek[1]) / face.unit - mark.at[1]]
          if (depthIn(mark.shape, left, up) > 0) found.push(`${id}: ${mark.id}`)
        }
      }
    expect([...new Set(found)]).toEqual([])
  })

  it('there is none of, too many of, or of a colour that is none, do no harm', () => {
    const def = faces.get('player:boy')!
    expect(on(def, { id: 'no:such' }, { id: 'core:heart', strength: 0 })).toEqual([])
    const [own] = on(def, { id: 'core:heart' })
    expect(on(def, { id: 'core:heart', color: 'url(x)', strength: NaN })[0]).toEqual(own)
    expect(on(def, { id: 'core:heart', strength: 99 })[0]!.strength).toBe(1)
    expect(on(def, ...Array.from({ length: 50 }, () => ({ id: 'core:heart' })))).toHaveLength(MOST_MARKS)
    // (a model that does not say where its eyes are)
    expect(on(ModelDefSchema.parse({ id: 'a:b', skinned: {} }).skinned!, { id: 'core:heart' })).toEqual([])
  })

  it('have the same name when they are the same, and another when colour or strength is another', () => {
    const def = faces.get('player:boy')!
    const key = (...of: Parameters<typeof on> extends [Skinned, ...infer R] ? R : never) => markKey(on(def, ...of))
    expect(key()).toBe('')
    expect(key({ id: 'core:heart' })).toBe(key({ id: 'core:heart' }))
    expect(
      new Set([key({ id: 'core:heart' }), key({ id: 'core:heart', color: '#00ff00' }), key({ id: 'core:heart', strength: 0.5 }), key({ id: 'core:star' })])
        .size,
    ).toBe(4)
  })

  it('of one cheek lie on the other, or on both, if that is said; those of both cheeks have no side', () => {
    for (const def of ['player:boy', 'villagers:bublik'].map((id) => faces.get(id)!)) {
      const { middle } = faceOf(def)!
      const [left, right, both] = (['left', 'right', 'both'] as const).map((side) => on(def, { id: 'core:mole', side })[0]!)
      expect(on(def, { id: 'core:mole' })[0]).toEqual(left)
      expect(right!.at[0] - middle).toBeCloseTo(middle - left!.at[0], 9)
      // (turned round with it)
      expect([right!.half[0], right!.half[1], right!.about]).toEqual([-left!.half[0], left!.half[1], null])
      expect([both!.at, both!.about]).toEqual([left!.at, middle])
      expect(new Set([left, right, both].map((m) => markKey([m!]))).size).toBe(3)
      expect(on(def, { id: 'core:freckles', side: 'right' })).toEqual(on(def, { id: 'core:freckles' }))
    }
  })

  it('are told from what they lie on: darker, or lighter where it is dark; a colour somebody named stays', () => {
    const light = (hex: string) => toLab(rgbOf(hex))[0]
    for (const mark of marks.values()) {
      if (mark.color === 'skin' || !mark.stands) continue
      for (const under of ['#fbe0d0', '#eab49d', '#aa6e52', '#5a3422', '#ba6428', '#4c4a5c', '#fffaf6', '#241c18']) {
        const got = standOut(light(mark.color), light(under), mark.stands)
        expect(Math.abs(got - light(under)), `${mark.id} on ${under}`).toBeGreaterThanOrEqual(Math.min(mark.stands, LIGHTER.by) - 1e-9)
        expect(got).toBeLessThanOrEqual(LIGHTER.most)
        expect(got).toBeGreaterThan(0.1)
      }
    }
    // (far enough already: its own)
    expect(standOut(0.4, 0.9, 0.2)).toBe(0.4)
    const def = faces.get('player:curly')!
    const { color, stands } = marks.get('core:freckles')!
    const [own, named] = [on(def, { id: 'core:freckles' }), on(def, { id: 'core:freckles', color: '#00ff00' })]
    expect([own[0]!.stands, named[0]!.stands]).toEqual([stands, 0])
    expect(markKey(own)).not.toBe(markKey(own.map((m) => ({ ...m, stands: 0 }))))
    expect(color).not.toBe('skin')
  })

  it('all have a name for the atelier', () => {
    for (const mark of marks.values()) expect(mark.name, mark.id).toBeTruthy()
  })

  it('of the colour of the skin take the dyed one, and nothing lies on hair or cloth', () => {
    const def = faces.get('player:boy')!
    const [plain, dyed] = [bareColors(def, []), bareColors(def, dyeRules(def, { s: '#503020' }))]
    def.surfaces!.forEach(({ is }, i) => expect(plain[i] === null, is).toBe(is !== 'skin' && is !== 'fur'))
    const skin = def.surfaces!.findIndex((s) => s.is === 'skin')
    expect(dyed[skin]![0]).toBeLessThan(plain[skin]![0])
  })

  it('brows painted in the picture are covered when one has others by what is round them as it is dyed; not where the game draws them', () => {
    const face = { browThick: 1.5 }
    expect(marksOn(faces.get('player:boy')!, { face }, get)).toHaveLength(0)
    const otter = faces.get('villagers:ponchik')!
    expect(marksOn(otter, {}, get)).toHaveLength(0)
    const [own] = marksOn(otter, { face }, get)
    const [dyed] = marksOn(otter, { face }, get, dyeRules(otter, { s: '#303a60' }))
    expect(own!.color).toEqual(rgbOf(otter.eyes!.brow.under!))
    expect(dyed!.color[2]).toBeGreaterThan(dyed!.color[0] as number)
  })

  it('what covers the brows takes the place of none of the marks one may have', () => {
    const all = Array.from({ length: 50 }, () => ({ id: 'core:heart' }))
    const laid = marksOn(faces.get('villagers:ponchik')!, { marks: all, face: { browTilt: 0.5 } }, get).map((m) => m.id)
    expect(laid).toEqual(['brows', ...Array.from({ length: MOST_MARKS }, () => 'core:heart')])
    expect(laid.length).toBeLessThanOrEqual(MOST_LAID)
  })

  it('a model says what of its face can be another, and nobody gets a second pair of brows or a patch for skin', () => {
    expect(faceAllows(faces.get('player:boy')!)).toEqual({ eyes: true, lashes: true, brows: true, marks: true, pale: true })
    // (hers and those of the other three stand out of the face: covered they would be bumps)
    for (const id of ['maggie', 'sailor', 'professor', 'curly']) expect(faceAllows(faces.get(`player:${id}`)!).brows, id).toBe(false)
    const badger = faces.get('villagers:bublik')!
    expect(faceAllows(badger)).toMatchObject({ brows: false, pale: false })
    // (in fur, but with nothing painted there)
    expect(faceAllows(faces.get('events:pip')!).brows).toBe(true)
    const face = { browThick: 1.5, browColor: '#ff0000' }
    expect(marksOn(badger, { face, marks: [{ id: 'core:pale' }] }, get)).toEqual([])
    expect(ownFace(badger, face, BuildLimitsSchema.parse({}), '#000000').eyes!.brow).toEqual(badger.eyes!.brow)
    expect(faceAllows(ModelDefSchema.parse({ id: 'a:b', skinned: {} }).skinned!)).toEqual({
      eyes: false,
      lashes: false,
      brows: false,
      marks: false,
      pale: false,
    })
  })
})

describe('whoever has marks', () => {
  afterEach(() => void vi.unstubAllGlobals())
  /** What a library is made of, for a test to put something of its own there. */
  interface Inside {
    marks: { get(id: string): MarkDef | undefined }
    load(...of: unknown[]): Promise<Template>
  }

  it('shares the picture with those who have the same and gives it back; on another’s head they are on that one', { timeout: 60_000 }, async () => {
    const { lib } = (await cast(['player:sailor'], true))[0]!
    // (its files have no pictures here: each skin gets one)
    const inside = lib as unknown as Inside
    inside.marks = { get }
    const load = inside.load.bind(lib)
    const asked: Array<Skinned | undefined> = []
    inside.load = async (...of) => {
      const t = await load(...of)
      for (const [source, coat] of t.coats!) {
        const map = ((source as MeshStandardMaterial).map = new Texture())
        const { make } = coat
        coat.make = (...by) => Object.assign(make(...by), { map })
      }
      const { face } = t
      return Object.assign(t, { pictures: noPictures(), face: (as?: Skinned) => (asked.push(as), face!(as)) })
    }
    const made: Array<{ texture: Texture; ids: string[] }> = []
    const gone: Texture[] = []
    lib.dyer = {
      ready: () => Promise.resolve(),
      dye: (_geometry, _map, _size, _def, _rules, own = []) => {
        const texture = new Texture()
        made.push({ texture, ids: own.map((m) => m.id) })
        return { texture, draw: () => undefined, dispose: () => void gone.push(texture) }
      },
    }
    const shown = async (id: string, look: SkinnedLook) => {
      const view = lib.create(id, look)
      await vi.waitFor(() => expect(view.children.length).toBe(1), 20_000)
      return view
    }
    const pictures = (view: Object3D) => skinsOf(view).map((s) => (s.material as MeshStandardMaterial).map)
    const look: SkinnedLook = { marks: [{ id: 'core:heart' }, { id: 'no:such' }] }
    const [one, two] = [await shown('player:maggie', look), await shown('player:maggie', look)]
    expect(made.map((m) => m.ids)).toEqual([['core:heart']])
    expect([pictures(one), pictures(two)]).toEqual([[made[0]!.texture], [made[0]!.texture]])
    const other = await shown('player:maggie', { marks: [{ id: 'core:heart', color: '#2080ff' }] })
    expect(pictures(other)).toEqual([made[1]!.texture])
    disposeView(one)
    lib.tidy(9999)
    expect(gone).toEqual([])
    disposeView(two)
    lib.tidy(9999)
    expect(gone).toEqual([made[0]!.texture])
    disposeView(other)

    made.length = asked.length = 0
    const mixed = await shown('player:maggie', { ...look, head: 'player:boy', face: { eyes: 1.1, lashes: 3, browTilt: 0.5 } })
    const marked = made.find((m) => m.ids.includes('core:heart'))!
    expect(marked.ids).toEqual(['core:heart'])
    const head = skinsOf(mixed).find((s) => s.name === 'head')!
    expect((head.material as MeshStandardMaterial).map).toBe(marked.texture)
    expect(made.filter((m) => m !== marked).flatMap((m) => m.ids)).toEqual([])
    expect(asked.some((as) => as?.eyes?.lashes === 3 && as.eyes.brow.tilt === 0.5 && as.eyes.brow.color)).toBe(true)
  })
})
