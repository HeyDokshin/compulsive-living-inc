/** One's own build, eyes, brows and what is drawn on the face: held to what a body can have, carried to another, kept, sent, thrown by the dice. */
import { describe, expect, it } from 'vitest'
import { colorGap } from '../../../src/engine/models/skinDye'
import { ModelSchema } from '../../../src/engine/types'
import { ClosetSchema, put } from '../../../src/plugins/wardrobe/closet'
import { decode, encode } from '../../../src/plugins/wardrobe/code'
import { anyone } from '../../../src/plugins/wardrobe/dice'
import { fitted, made, pictured, remade, wear, type Model } from '../../../src/plugins/wardrobe/dress'
import { mend, OutfitSchema, outfitOf } from '../../../src/plugins/wardrobe/outfit'
import type { Part } from '../../../src/plugins/wardrobe/pages'
import { halfTurn } from '../../../src/plugins/wardrobe/turn'
import { MOST_MARKS } from '../../../src/sdk'
import { repoJson5 } from '../../helpers/content'
import { bodyIn, LOOKS, MARKS, MODELS, STOCK } from './choices'

/** Someone of whom all is their own. */
const OWN = {
  build: { height: 1.08, head: 0.96, girth: 1.12 },
  face: { eyes: 1.15, lashes: 3, browThick: 1.4, browArch: 1.9, browTilt: -0.7, browColor: '#2a1a10' },
  marks: [
    { id: 'core:freckles', strength: 0.5 },
    { id: 'core:mole', side: 'both' },
    { id: 'core:star', color: '#4a93d6', side: 'right' },
  ],
} satisfies Partial<Model>
const boy = { shape: 'skinned', ref: 'player:boy', palette: {}, clothing: {}, wear: {} } as unknown as Model
const own = { ...boy, ...OWN } as Model
const to = (now: Model, what: { skin?: string; head?: string }) => {
  const next = wear(now, remade(now, what, STOCK))
  return fitted(next, bodyIn(next.ref!, next.head))
}

describe('what is one’s own', () => {
  it('stays as it is on a body that can have it', () => {
    expect(fitted(own, bodyIn('player:boy'))).toEqual(own)
    expect(ModelSchema.parse(JSON.parse(JSON.stringify(own)))).toMatchObject(OWN)
  })

  it('is held to the limits, left out where it is nothing or what it was made with', () => {
    const wild = {
      ...boy,
      build: { height: 9, head: 1, girth: 0.1 },
      face: { eyes: 0.1, lashes: 99, browTilt: 0, eyeColor: '#112233', brows: 'thin' },
      marks: [{ id: 'core:heart', strength: 7, color: 'red' }, { id: 'core:heart' }, { id: 'no:such' }],
    } as unknown as Model
    const { limits } = bodyIn('player:boy')
    expect(fitted(wild, bodyIn('player:boy'))).toEqual({
      ...boy,
      build: { height: limits!.height.most, girth: limits!.girth.least },
      face: { eyes: limits!.eyes.least, lashes: 4 },
      marks: [{ id: 'core:heart', strength: 1 }],
    })
  })

  it('goes with another head and other clothes as far as they can have it', () => {
    const boys = to(own, { skin: 'player:maggie' })
    expect(boys).toMatchObject({ ref: 'player:maggie', head: 'player:boy', ...OWN })
    // (her brows are of the picture: of the shape nothing is left, the colour goes to them, and back again)
    const hers = to(own, { head: 'player:maggie' })
    expect(hers).toMatchObject({ build: OWN.build, marks: OWN.marks, palette: { b: '#2a1a10' } })
    expect(Object.keys(hers.face!)).toEqual(['eyes', 'lashes'].filter((k) => k in hers.face!))
    expect(to(hers, { head: 'player:boy' })).toMatchObject({ palette: {}, face: { browColor: '#2a1a10' } })
    expect(to(hers, { head: 'player:boy' }).palette!.b).toBeUndefined()
  })

  it('is over with another ready-made character, and as it was made there is nothing of it', () => {
    for (const ref of ['player:boy', 'player:curly']) {
      const next = wear(own, made(STOCK, { ref }))
      expect([next.build, next.face, next.marks]).toEqual([undefined, undefined, undefined])
    }
  })

  it('is what each body can show: no blush taken from fur that has none of it, no brows where there are none', () => {
    for (const { skin } of LOOKS) {
      const { allows, marks, limits } = bodyIn(skin)
      expect(marks.length, skin).toBeGreaterThan(5)
      expect(marks.some((m) => m.color === 'skin')).toBe(allows!.pale)
      expect(limits!.girth.most).toBeLessThanOrEqual(1.15)
    }
    expect(bodyIn('villagers:iriska').limits!.girth.most).toBe(1)
    // (every one of the heroes has brows whose colour can be another)
    for (const o of LOOKS.filter((l) => l.of === 'people')) expect(bodyIn(o.skin).allows!.brows || 'b' in bodyIn(o.skin).colors, o.skin).toBe(true)
  })

  it('is in the pictures it is seen in', () => {
    expect(pictured(own, 'face')).toMatchObject({ build: { head: 0.96 }, face: OWN.face, marks: OWN.marks })
    expect(Object.keys(pictured(own, 'face').build!)).toEqual(['head'])
    // (close to the eyes and the cheeks: what is drawn there is seen)
    expect(pictured(own, 'features')).toEqual(pictured(own, 'face'))
    expect(pictured(own, 'whole')).toMatchObject(OWN)
    expect(pictured(own, 'back')).toMatchObject({ build: OWN.build })
    expect(Object.keys(pictured(own, 'back'))).not.toEqual(expect.arrayContaining(['marks']))
  })
})

describe('an outfit with it', () => {
  const outfit = outfitOf(own)

  it('is kept whole, and put on again', () => {
    expect(mend(outfit, STOCK)).toEqual({ outfit, whole: true })
    expect(wear(boy, outfit)).toEqual(own)
    const saved = JSON.parse(JSON.stringify({ outfits: put([], outfit, 8), colors: [] })) as unknown
    expect(ClosetSchema.parse(saved).outfits[0]!.outfit).toEqual(outfit)
    expect(outfitOf(boy)).not.toHaveProperty('marks')
  })

  it('loses what is unknown or cannot be here, and says so', () => {
    const odd = (what: object) => mend({ ...outfitOf(boy), ...what }, STOCK)!
    expect(odd({ marks: [{ id: 'no:such' }, { id: 'core:heart' }] })).toMatchObject({ outfit: { marks: [{ id: 'core:heart' }] }, whole: false })
    expect(odd({ marks: 'all of them', build: 5, face: null })).toEqual({ outfit: outfitOf(boy), whole: true })
    expect(odd({ marks: [null, 5, { id: 'core:freckles', side: 'left' }] })).toMatchObject({ outfit: { marks: [{ id: 'core:freckles' }] }, whole: false })
    expect(odd({ build: { height: 3 } })).toMatchObject({ outfit: { build: { height: 1.12 } }, whole: false })
    expect(odd({ build: { width: 3 } }).whole).toBe(false)
    expect(odd({ face: { nose: 2 } }).whole).toBe(false)
    const many = Array.from({ length: 30 }, () => MARKS.map(({ id }) => ({ id }))).flat()
    expect(odd({ marks: many }).outfit.marks!.length).toBeLessThanOrEqual(MOST_MARKS)
    for (const part of [odd({ face: { browColor: 'red', lashes: NaN } }), odd({ marks: many })]) expect(OutfitSchema.parse(part.outfit)).toEqual(part.outfit)
  })

  it('is sent as a code, and one with nothing of it is as short as it was', () => {
    expect(mend(decode(encode(outfit)) as object, STOCK)).toEqual({ outfit, whole: true })
    const mixed = { ...outfit, head: 'player:professor', build: { girth: 0.94 }, face: {}, marks: [{ id: 'core:blush', color: '#ec6f68' }] }
    expect(mend(decode(encode(mixed)) as object, STOCK)).toMatchObject({
      outfit: { head: 'player:professor', build: { girth: 0.94 }, marks: mixed.marks },
      whole: true,
    })
    const plain = encode(outfitOf(boy))
    expect(Object.keys(decode(plain) as object)).toEqual(['skin', 'palette', 'clothing', 'wear'])
    expect(encode({ ...outfitOf(boy), marks: [], build: {}, face: {} })).toBe(plain)
  })
})

describe('the dice', () => {
  const chances = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const rolls = (chance: number, locked: Part[] = [], now = own) =>
    Array.from({ length: 200 }, (_, i) => {
      const model = wear(now, anyone({ stock: STOCK, now, random: chances((i + 1) * 7919), things: 0.3, own: chance, locked: new Set(locked) }))
      return fitted(model, bodyIn(model.ref!, model.head))
    })

  it('give it to few, and gently', () => {
    for (const m of rolls(0)) expect([m.build, m.face, m.marks]).toEqual([undefined, undefined, undefined])
    const got = rolls(0.15)
    for (const some of [got.filter((m) => m.build), got.filter((m) => m.marks)]) {
      expect(some.length).toBeGreaterThan(5)
      expect(some.length).toBeLessThan(120)
    }
    for (const m of rolls(1)) {
      const { limits } = bodyIn(m.ref!, m.head)
      expect(Math.abs((m.build?.height ?? 1) - 1)).toBeLessThanOrEqual((limits!.height.most - 1) / 2 + 0.005)
      expect(m.marks?.length).toBe(1)
    }
  })

  it('leave the build alone when that is locked, and all of the face when that is', () => {
    for (const m of rolls(1, ['build'])) expect(m.build!.height).toBe(OWN.build.height)
    for (const m of rolls(1, ['face'])) expect([m.head ?? m.ref, m.face, m.marks]).toEqual(['player:boy', OWN.face, OWN.marks])
    const hers = to(own, { head: 'player:maggie' })
    for (const m of rolls(1, ['face'], hers)) expect([m.palette!.b, m.marks]).toEqual(['#2a1a10', OWN.marks])
  })

  it('take no body that cannot be built so while the build is locked', () => {
    const wide = { ...boy, build: { girth: 1.15 } } as Model
    const got = rolls(0, ['build'], wide)
    for (const m of got) expect(m.build, m.ref).toEqual(wide.build)
    expect(new Set(got.map((m) => m.ref)).size).toBeGreaterThan(5)
    // (made as they are, or slimmer, anybody will do)
    for (const now of [boy, { ...boy, build: { girth: 0.9 } } as Model]) expect(rolls(0, ['build'], now).some((m) => m.ref === 'villagers:iriska')).toBe(true)
  })

  it('make no double of a neighbour', () => {
    const { entries } = repoJson5<{ entries: Array<{ id: string; skin: string; colors: Record<string, string> }> }>(
      'content/villagers/villagers.villagers.json5',
    )
    let animals = 0
    for (let i = 1; i <= 300; i++) {
      const m = wear(boy, anyone({ stock: STOCK, now: boy, random: chances(i * 7919), things: 0, neighbours: entries, coat: 0.2 }))
      const [head, { fur, colors }] = [m.head ?? m.ref!, bodyIn(m.ref!, m.head)]
      const coats = entries.filter((v) => v.skin === head)
      if (!coats.length) continue
      animals++
      for (const v of coats) {
        const far = [...fur].filter(
          (c) =>
            colorGap(m.palette![c] ?? colors[c]!, v.colors[c] ?? MODELS.get(head)!.skinned!.surfaces!.find((s) => s.dye === c)?.color ?? colors[c]!) >= 0.19,
        )
        expect(far.length, `${head} like ${v.id}`).toBeGreaterThan(0)
      }
    }
    expect(animals).toBeGreaterThan(50)
  })
})

it('for a patch on the back they turn it to the camera, however they stood, and their face again after it', () => {
  for (const from of [0, 1.4, -2, 3, 7.9, -11]) {
    const back = halfTurn(from, true)
    expect(Math.cos(back)).toBeCloseTo(-1, 9)
    expect(Math.abs(back - from)).toBeLessThanOrEqual(Math.PI + 1e-9)
    expect(Math.cos(halfTurn(back + 0.7, false))).toBeCloseTo(1, 9)
  }
})
