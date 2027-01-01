/** Skinned characters in other colours: what a dye makes of a colour, whom it reaches, and how long its picture lives. */
import { BufferAttribute, BufferGeometry, Mesh, MeshLambertMaterial, Quaternion, Scene, Texture, type MeshStandardMaterial, type Object3D } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ModelDefSchema, RigDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import { ModelLibrary } from '../../../src/engine/models/ModelLibrary'
import {
  channelsOf,
  dyed,
  dyedFace,
  dyedOf,
  dyeKey,
  dyeRules,
  dyeSpot,
  rgbOf,
  stretchedFirst,
  toLab,
  type Dyer,
  type DyeRule,
  type Rgb,
} from '../../../src/engine/models/skinDye'
import { kindFinder } from '../../../src/engine/models/skinKinds'
import { LAYS, type Coat } from '../../../src/engine/models/skinnedTypes'
import { Registry } from '../../../src/engine/registry/Registry'
import { disposeView } from '../../../src/engine/render/disposeView'
import { EntityViews } from '../../../src/engine/render/EntityViews'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'
import { createSkinFace } from '../../../src/engine/render/skinFace'
import { noPictures } from '../../helpers/models'

type Skinned = NonNullable<ModelDef['skinned']>
const skinnedOf = (skinned: object): Skinned => ModelDefSchema.parse({ id: 'a:b', skinned }).skinned!
/** How far apart two colours look (OKLab, in hundredths: about what one step is to the eye). */
const apart = (a: Rgb, b: Rgb) => Math.hypot(...toLab(a).map((v, i) => v - toLab(b)[i]!)) * 100
const lightness = (c: Rgb) => toLab(c)[0]

describe('a dye', () => {
  const cloths: Array<[string, string]> = [
    ['#8ab3dc', '#f2c230'],
    ['#4a2414', '#f2efe9'],
    ['#e9e2d6', '#26262c'],
    ['#cda171', '#ffffff'],
    ['#cda171', '#0a0a0c'],
  ]
  it.each(cloths)('%s made %s is that at the mean', (ref, to) => {
    expect(apart(dyed(rgbOf(ref), rgbOf(ref), rgbOf(to)), rgbOf(to))).toBeLessThan(3)
  })

  it.each(cloths)('%s made %s: of its folds the lighter stay lighter', (ref, to) => {
    const [r, g, b] = rgbOf(ref)
    const folds = [0.3, 0.6, 0.85, 1].map((k) => dyed([r * k, g * k, b * k], rgbOf(ref), rgbOf(to)))
    for (let i = 1; i < folds.length; i++) expect(lightness(folds[i]!)).toBeGreaterThan(lightness(folds[i - 1]!))
  })

  it('leaves nearly black what was so in light fur (an outline, a lash) when the fur becomes white, but not the depths of dark hair', () => {
    expect(lightness(dyed(rgbOf('#15110f'), rgbOf('#cda171'), rgbOf('#f6f4ef')))).toBeLessThan(0.35)
    expect(lightness(dyed(rgbOf('#1c0d08'), rgbOf('#4a2414'), rgbOf('#e8d8a0')))).toBeGreaterThan(0.6)
  })
})

describe('brows of the picture', () => {
  const HAIR = '#4a2414'
  const def = skinnedOf({
    surfaces: [
      { color: HAIR, is: 'hair', from: 1.3, to: 1.35, within: 0.2, front: 0.1, dye: 'b' },
      { color: '#eab49d', is: 'skin' },
      { color: HAIR, is: 'hair', from: 1, dye: 'h' },
      { color: '#6c3b18', is: 'hair', from: 1, dye: 'h' },
    ],
  })
  const whole = skinnedOf({ surfaces: def.surfaces!.slice(1) })
  type At = [x: number, y: number, z: number]
  const brow: At = [0.1, 1.32, 0.3]
  const curl: At = [0.3, 1.32, 0.3]

  it('go with the hair to the last bit while nobody dyes them', () => {
    for (const at of [brow, curl])
      expect(dyeSpot(def, dyeRules(def, { h: '#e8c878' }), rgbOf('#52290f'), ...at)).toEqual(
        dyeSpot(whole, dyeRules(whole, { h: '#e8c878' }), rgbOf('#52290f'), ...at),
      )
  })

  it('have a colour of their own, and the hair keeps its', () => {
    const rules = dyeRules(def, { h: '#e8c878', b: '#2060c0' })
    expect(apart(dyeSpot(def, rules, rgbOf(HAIR), ...brow), rgbOf('#2060c0'))).toBeLessThan(3)
    expect(dyeSpot(def, rules, rgbOf(HAIR), ...curl)).toEqual(dyeSpot(whole, dyeRules(whole, { h: '#e8c878' }), rgbOf(HAIR), ...curl))
    expect(dyeSpot(def, dyeRules(def, { b: '#2060c0' }), rgbOf(HAIR), ...curl)).toEqual(rgbOf(HAIR))
  })
})

const CAT = skinnedOf({
  surfaces: [
    { color: '#cda171', is: 'fur', from: 1, dye: 's' },
    { color: '#e9e2d6', is: 'fur', from: 1, dye: 'S' },
    { color: '#cda171', is: 'cloth', to: 1 },
    { color: '#4060a0', is: 'cloth', to: 1, dye: 't' },
  ],
  eyes: { left: [0.1, 1.3], right: [-0.1, 1.3], size: [0.03, 0.04], lid: '#cfa473', color: '#2b1d17', drawn: true },
  mouth: { at: [0, 1.2], wide: 0.05, lip: '#c99c6d' },
})

describe('whom a dye reaches', () => {
  const white = dyeRules(CAT, { s: '#f2efe9' })

  it('only channels the model has, and colours that are colours', () => {
    expect(channelsOf(CAT)).toEqual(['s', 'S', 't'])
    expect(dyeRules(CAT, { s: '#f2efe9', h: '#000000', t: 'own', k: '#ff0000' }).map((r) => r.channel)).toEqual(['s'])
  })

  it('a colour of the fur, where the fur is: the same colour lower down is a coat', () => {
    const fur = rgbOf('#cda171')
    expect(apart(dyeSpot(CAT, white, fur, 0, 1.2, 0), rgbOf('#f2efe9'))).toBeLessThan(3)
    expect(dyeSpot(CAT, white, fur, 0, 0.6, 0)).toBe(fur)
  })

  it('not another channel’s colour beside it', () => {
    const light = rgbOf('#e9e2d6')
    expect(dyeSpot(CAT, white, light, 0, 1.2, 0)).toBe(light)
  })

  it('a cloth nobody dyes, near the colour of the fur and as high up, stays: it is a surface of its own', () => {
    const scarf = skinnedOf({
      surfaces: [
        { color: '#cda171', is: 'fur', dye: 's' },
        { color: '#c08a5c', is: 'wool' },
      ],
    })
    const cloth = rgbOf('#c08a5c')
    const rules = dyeRules(scarf, { s: '#30303a' })
    expect(apart(cloth, rgbOf('#cda171'))).toBeLessThan(12)
    expect(dyeSpot(scarf, rules, cloth, 0, 1.2, 0)).toBe(cloth)
    // (the lighter and the darker of its threads too, not the one colour alone)
    for (const k of [0.94, 1.03]) expect(apart(dyeSpot(scarf, rules, cloth.map((v) => v * k) as unknown as Rgb, 0, 1.2, 0), cloth)).toBeLessThan(6)
    // …and were it not one, it would go with the fur
    expect(apart(dyeSpot({ ...scarf, surfaces: scarf.surfaces!.slice(0, 1) }, rules, cloth, 0, 1.2, 0), cloth)).toBeGreaterThan(20)
  })

  it('half of the way from one colour of the fur to another is half of the dye: no edge comes into a soft passage', () => {
    const dark = dyeRules(CAT, { s: '#30303a' })
    const [a, b] = [rgbOf('#cda171'), rgbOf('#e9e2d6')]
    const way = Array.from({ length: 41 }, (_, i) => lightness(dyeSpot(CAT, dark, a.map((v, k) => v + ((b[k]! - v) * i) / 40) as unknown as Rgb, 0, 1.2, 0)))
    expect(way[40]! - way[0]!).toBeGreaterThan(0.5)
    for (let i = 1; i < way.length; i++) expect(way[i]! - way[i - 1]!).toBeLessThan(0.1)
  })

  it('of two surfaces of one colour in one place only the first: the other’s dye does not come through', () => {
    const blaze = { color: '#f0e9dd', is: 'fur', within: 0.2, dye: 'h' }
    const [rim, cheeks] = [
      { color: '#a49d93', is: 'fur', dye: 'd' },
      { color: '#f0e9dd', is: 'fur', dye: 'S' },
    ]
    const [both, alone] = [skinnedOf({ surfaces: [blaze, rim, cheeks] }), skinnedOf({ surfaces: [blaze, rim] })]
    const dyes = { h: '#a4521f', d: '#a4521f', S: '#f8e4bc' }
    for (const spot of ['#f0e9dd', '#cac3b8', '#bfb8ad'].map(rgbOf))
      expect(dyeSpot(both, dyeRules(both, dyes), spot, 0.1, 1.4, 0)).toEqual(dyeSpot(alone, dyeRules(alone, dyes), spot, 0.1, 1.4, 0))
    // (where the first is not, the second has it)
    expect(apart(dyeSpot(both, dyeRules(both, dyes), rgbOf('#f0e9dd'), 0.5, 1.4, 0), rgbOf(dyes.S))).toBeLessThan(3)
  })

  it('the lids and the lips go with the fur, the drawn eyes have a colour of their own', () => {
    const face = dyedFace(CAT, white, { s: '#f2efe9', e: '#3a7a4a' })
    const round = dyeSpot(CAT, white, rgbOf('#cda171'), 0.1, 1.36, 0.1)
    expect(apart(rgbOf(face.eyes!.lid!), round)).toBeLessThan(5)
    expect(apart(rgbOf(face.mouth!.lip!), round)).toBeLessThan(5)
    expect(face.eyes!.color).toBe('#3a7a4a')
    expect(dyedFace(CAT, [], undefined)).toEqual(CAT)
  })

  it('so do the brows drawn over the eyes, and those with no colour stay so', () => {
    const brows = (color?: string) => skinnedOf({ ...CAT, eyes: { ...CAT.eyes, brow: { over: 0.08, ...(color ? { color } : {}) } } })
    const brow = dyedFace(brows('#b58a5c'), white, { s: '#f2efe9' }).eyes!.brow!
    expect(lightness(rgbOf(brow.color!))).toBeGreaterThan(lightness(rgbOf('#b58a5c')) + 0.1)
    expect(brow.over).toBe(0.08)
    expect(dyedFace(brows(), white, { s: '#f2efe9' }).eyes!.brow).toEqual(brows().eyes!.brow)
  })

  it('lids without a colour of their own stay so: they are of the dyed picture under them; an iris takes the colour of the eyes', () => {
    const { lid, ...eyes } = CAT.eyes!
    expect(lid).toBeDefined()
    const face = dyedFace({ ...CAT, eyes: { ...eyes, iris: '#8a2a2a' } }, white, { s: '#f2efe9', e: '#3a7a4a' })
    expect(face.eyes!.lid).toBeUndefined()
    expect(face.eyes!.iris).toBe('#3a7a4a')
    expect(face.eyes!.color).toBe(eyes.color)
  })

  it('a blush stays a blush on skin of another colour, and cloth is all of one hue', () => {
    const red = (c: Rgb) => toLab(c)[1]
    const [skin, blush, brown] = ['#f4bca0', '#f0957f', '#8a5a3c'].map(rgbOf) as [Rgb, Rgb, Rgb]
    expect(red(dyed(blush, skin, brown, true)) - red(brown)).toBeGreaterThan(0.02)
    expect(red(dyed(blush, skin, brown)) - red(brown)).toBeLessThan(0.01)
  })

  it('what a model is made of does not ask about dyes', () => {
    const find = kindFinder(CAT.surfaces!)
    const plain = kindFinder(CAT.surfaces!.map(({ dye: _, ...s }) => s))
    for (const hex of ['#cda171', '#e9e2d6', '#4060a0', '#101010'])
      for (const y of [0.5, 1.4]) {
        const [r, g, b] = rgbOf(hex).map((v) => v * 255) as [number, number, number]
        expect(find(r, g, b, y)).toBe(plain(r, g, b, y))
      }
  })
})

it('a triangle stretched over the picture goes under the others: they have their own places on top of it', () => {
  const geometry = new BufferGeometry()
  // four of one size on the body; the second takes a hundred times as much of the picture as the others
  const place = [0, 1, 2, 3].flatMap((x) => [x, 0, 0, x + 1, 0, 0, x, 1, 0])
  const picture = [0.1, 1, 0.1, 0.1].flatMap((d) => [0, 0, d, 0, 0, d])
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(place), 3))
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(picture), 2))
  geometry.setIndex([...Array(12).keys()])
  stretchedFirst(geometry)
  expect([...geometry.index!.array]).toEqual([3, 4, 5, 0, 1, 2, 6, 7, 8, 9, 10, 11])
  stretchedFirst(geometry)
  expect([...geometry.index!.array].slice(0, 3)).toEqual([3, 4, 5])
})

describe('the name of a look', () => {
  it('is empty when nothing of it applies, and the same for the same dyes', () => {
    expect(dyeKey(undefined, undefined, ['s', 't'])).toBe('')
    expect(dyeKey({ k: '#ff0000', h: '#112233' }, { wrap: { quality: 'normal', color: '#112233' } }, ['s', 't'])).toBe('')
    expect(dyeKey({ s: '#ffffff' }, undefined, [])).toBe('')
    expect(dyeKey({ t: '#AABBCC', s: '#ffffff', k: '#123456' }, undefined, ['s', 't'])).toBe(dyeKey({ s: '#ffffff', t: '#aabbcc' }, {}, ['t', 's']))
  })

  it('tells cloths apart by all that is laid on them', () => {
    const names = [
      dyeKey({ t: '#112233' }, undefined, ['t']),
      dyeKey({}, { t: { quality: 'patterned', pattern: 'dots', color: '#112233' } }, ['t']),
      dyeKey({}, { t: { quality: 'patterned', pattern: 'stars', color: '#112233' } }, ['t']),
      dyeKey({}, { t: { quality: 'patterned', pattern: 'stars', color: '#112233', size: 'small' } }, ['t']),
      dyeKey({}, { t: { quality: 'normal', weave: 'rib', color: '#112233' } }, ['t']),
      dyeKey({}, { t: { quality: 'mythical', color: '#112233' } }, ['t']),
    ]
    expect(new Set(names).size).toBe(names.length)
    // (plain cloth of a colour is that colour)
    expect(dyeKey({}, { t: { quality: 'normal', color: '#112233' } }, ['t'])).toBe(names[0])
  })
})

describe('a patch', () => {
  const HEART = { quality: 'patterned', pattern: 'hearts', color: '#A8323C' } as const
  const SEWN: Skinned = { ...CAT, patches: { chestPatch: [0.1, 0.8, 0.08] } }

  it('is of the look where the model has a place for it, and only there', () => {
    expect([dyedOf(CAT), dyedOf(SEWN)]).toEqual([channelsOf(CAT), [...channelsOf(CAT), 'chestPatch']])
    const clothing = { chestPatch: HEART, backPatch: HEART }
    expect(dyeRules(SEWN, {}, clothing)).toEqual([{ channel: 'chestPatch', ref: rgbOf('#a8323c'), to: rgbOf('#a8323c'), finish: HEART }])
    expect(dyeRules(CAT, {}, clothing)).toEqual([])
    expect(dyeKey({}, clothing, dyedOf(CAT))).toBe('')
    const other = { chestPatch: { ...HEART, pattern: 'stars' as const } }
    expect(new Set(['', dyeKey({}, clothing, dyedOf(SEWN)), dyeKey({}, other, dyedOf(SEWN)), dyeKey({ t: '#112233' }, clothing, dyedOf(SEWN))]).size).toBe(4)
  })

  it('leaves the dyes, the lids and the lips as they were', () => {
    const rules = dyeRules(SEWN, {}, { chestPatch: HEART })
    expect(dyeSpot(SEWN, rules, rgbOf('#4060a0'), 0.1, 0.8, 0.1)).toEqual(rgbOf('#4060a0'))
    expect(dyedFace(SEWN, rules, {})).toEqual(SEWN)
  })
})

describe('the picture of a dyed one', () => {
  const open: ModelLibrary[] = []
  afterEach(() => {
    for (const lib of open.splice(0)) lib.dispose()
  })

  function library(skinned = CAT) {
    const models = new Registry('models', ModelDefSchema)
    models.register({ id: 't:cat', url: 't:cat', skinned: { ...skinned, light: 't:cat_light' } } as never, 't')
    models.register({ id: 't:cat_light', url: 't:cat_light' } as never, 't')
    const lib = new ModelLibrary(createSceneUniforms(), models, new Registry('rigs', RigDefSchema))
    const maps: Texture[] = []
    const load = () => {
      const map = new Texture()
      maps.push(map)
      const source = new MeshLambertMaterial({ map })
      const scene = new Scene()
      scene.add(new Mesh(new BufferGeometry(), source))
      const coats = new Map<unknown, Coat>([[source, { make: () => new MeshLambertMaterial({ map }), fur: null }]])
      const lays = Object.fromEntries(LAYS.map((lay) => [lay, []]))
      return Promise.resolve({
        scene,
        pictures: noPictures(),
        coats,
        face: (as = CAT) => createSkinFace(as),
        scale: 1,
        clips: new Map(),
        roles: {},
        hits: {},
        grip: new Quaternion(),
        lays,
        soft: [],
        idleRise: 0,
      })
    }
    Object.assign(lib.skinned, { load })
    const made: Array<{ map: Texture; rules: readonly DyeRule[]; texture: Texture }> = []
    const freed: Texture[] = []
    const dyer: Dyer = {
      ready: () => Promise.resolve(),
      dye: (_, map, _size, _def, rules) => {
        const texture = new Texture()
        made.push({ map, rules, texture })
        return { texture, draw: () => {}, dispose: () => void freed.push(texture) }
      },
    }
    lib.skinned.dyer = dyer
    open.push(lib)
    return { lib, maps, made, freed, wait: (seconds: number) => lib.updateFur(1, seconds) }
  }
  const shown = (view: Object3D) => vi.waitFor(() => expect(view.children.length).toBe(1))
  const pictureOf = (view: Object3D) => {
    let map: Texture | null = null
    view.traverse((o) => void ((o as Mesh).isMesh && (map = ((o as Mesh).material as MeshStandardMaterial).map)))
    return map
  }

  it('is the file’s own, the very same, when nothing dyes them', async () => {
    const { lib, maps, made } = library()
    const views = [undefined, {}, { palette: { k: '#ff0000', h: '#00ff00' } }].map((dye) => lib.skinned.create('t:cat', { dye }))
    await Promise.all(views.map(shown))
    for (const view of views) expect(pictureOf(view)).toBe(maps[0])
    expect(made).toHaveLength(0)
  })

  it('is one for all who are dyed alike, and goes with the last of them', async () => {
    const { lib, made, freed, wait } = library()
    const [one, other, third] = ([{ s: '#ffffff' }, { s: '#FFFFFF', k: '#101010' }, { s: '#202020' }] as Record<string, string>[]).map((palette) =>
      lib.skinned.create('t:cat', { dye: { palette } }),
    ) as [Object3D, Object3D, Object3D]
    await Promise.all([one, other, third].map(shown))
    expect(made).toHaveLength(2)
    expect(pictureOf(one)).toBe(made[0]!.texture)
    expect(pictureOf(other)).toBe(made[0]!.texture)
    expect(pictureOf(third)).toBe(made[1]!.texture)
    disposeView(one)
    wait(60)
    expect(freed).toEqual([])
    disposeView(other)
    // (long before the file goes: whoever tries on forty colours does not keep forty pictures)
    wait(5)
    expect(freed).toEqual([made[0]!.texture])
  })

  it('is made for the lighter look by itself, of its own file', async () => {
    const { lib, maps, made } = library()
    const dye = { palette: { s: '#ffffff' } }
    const full = lib.skinned.create('t:cat', { dye })
    lib.skinned.light = true
    const light = lib.skinned.create('t:cat', { dye })
    await Promise.all([full, light].map(shown))
    expect(made.map((m) => m.map)).toEqual(maps)
    expect(pictureOf(full)).not.toBe(pictureOf(light))
  })

  it('that could not be made leaves them as they are in the file', async () => {
    const { lib, maps } = library()
    const said = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    lib.skinned.dyer!.dye = () => {
      throw new Error('no card')
    }
    const view = lib.skinned.create('t:cat', { dye: { palette: { s: '#ffffff' } } })
    await shown(view)
    expect(pictureOf(view)).toBe(maps[0])
    expect(said).toHaveBeenCalledTimes(1)
    said.mockRestore()
  })

  it('that was on its way as the models were dropped is made anew of the new file', async () => {
    const { lib, maps, made } = library()
    const view = lib.skinned.create('t:cat', { dye: { palette: { s: '#ffffff' } } })
    lib.clear()
    await shown(view)
    expect(maps).toHaveLength(2)
    expect(made.map((m) => m.map)).toEqual([maps[1]])
    expect(pictureOf(view)).toBe(made[0]!.texture)
  })

  it('is whole for the one who is seen closely, dyed or not, and may be smaller for who only passes by', async () => {
    const { lib } = library()
    const close: string[] = []
    const { load } = lib.skinned as unknown as { load: () => Promise<{ pictures: object }> }
    const pictures = { hold: () => Promise.resolve(void close.push('asked')), closely: () => (close.push('closely'), () => void close.push('no more')) }
    Object.assign(lib.skinned, { load: async () => ({ ...(await load()), pictures: { ...noPictures(), ...pictures } }) })
    for (const dye of [{}, { palette: { s: '#ffffff' } }]) {
      close.length = 0
      const passing = lib.skinned.create('t:cat', { dye, passing: true })
      await shown(passing)
      expect(new Set(close)).toEqual(new Set(['asked']))
      close.length = 0
      const hero = lib.skinned.create('t:cat', { dye })
      await shown(hero)
      // (before the pictures are asked for: they are made in the right size at once)
      expect(close[0]).toBe('closely')
      disposeView(hero)
      await vi.waitFor(() => expect(close.at(-1)).toBe('no more'))
      disposeView(passing)
      lib.clear()
    }
  })

  it('comes with an entity’s palette and cloths', () => {
    const asked = (skinned: Skinned) => {
      const { lib } = library(skinned)
      const create = vi.spyOn(lib.skinned, 'create')
      const spec = {
        shape: 'skinned',
        ref: 't:cat',
        palette: { s: '#ffffff' },
        clothing: { t: { quality: 'normal', color: '#112233' } },
        size: [1, 1, 1],
        color: '#fff',
        anchor: 'bottom',
      }
      new EntityViews(lib.uniforms, lib).make(spec as never)
      return create.mock.calls[0]![1]!.dye
    }
    expect(asked(CAT)).toMatchObject({ palette: { s: '#ffffff' }, clothing: { t: { color: '#112233' } } })
  })
})
