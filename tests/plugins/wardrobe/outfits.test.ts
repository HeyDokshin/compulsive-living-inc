/** Outfits: what is kept of a character, mended where the island has not all of it; the eight kept; the code of one. */
import { describe, expect, it } from 'vitest'
import { ModelSchema } from '../../../src/engine/types'
import { ClosetSchema, drop, NAME_LENGTH, put, rename, type Kept } from '../../../src/plugins/wardrobe/closet'
import { decode, encode } from '../../../src/plugins/wardrobe/code'
import { wear, type Model } from '../../../src/plugins/wardrobe/dress'
import { mend, OutfitSchema, outfitOf, type Outfit } from '../../../src/plugins/wardrobe/outfit'
import { encodePattern, PATTERN_GRID } from '../../../src/sdk'
import released from '../../fixtures/heroes-0.99.0.json'
import { STOCK } from './choices'

const hero = { shape: 'skinned', ref: 'player:boy' } as unknown as Model
const OWN = encodePattern(Array.from({ length: PATTERN_GRID ** 2 }, (_, i) => i % 3 === 0))
/** Something of everything there is to choose. */
const FULL: Outfit = {
  skin: 'player:boy',
  palette: { h: '#8fd3c0', e: '#3f6fa8', o: '#123456', H: '#b8322c' },
  clothing: { t: { quality: 'patterned', color: '#112233', weave: 'rib', pattern: OWN }, hat: { quality: 'mythical', color: '#b8322c' } },
  wear: { hat: 'worn:beret', wrap: 'wardrobe:neck_scarf_cozy', bag: 'workshops:none' },
}
FULL.wear.bag = 'worn:satchel'
/** The same, as a game of version 1 wrote it. */
const OLD =
  'LOOK1-WyJwbGF5ZXI6Ym95IiwiSGI4MzIyY2UzZjZmYThoOGZkM2MwbzEyMzQ1NiIseyJoYXQiOlsyLCJiODMyMmMiLDBdLCJ0IjpbMywiMTEyMjMzIiwicmliIiwib3duOjkyNDkyNDkyNDkyNDkyNDkyNDkyNDkyNDkyNDkyNDkyNDkyNCJdfSx7ImJhZyI6Indvcm46c2F0Y2hlbCIsImhhdCI6Indvcm46YmVyZXQiLCJ3cmFwIjoid2FyZHJvYmU6bmVja19zY2FyZl9jb3p5In1dys'

/** …and with patches, one of a pattern of one's own. */
const SEWN: Outfit = {
  ...FULL,
  clothing: {
    ...FULL.clothing,
    chestPatch: { quality: 'patterned', color: '#a8323c', pattern: OWN },
    backPatch: { quality: 'patterned', color: '#2d3f6e', pattern: 'hearts' },
  },
}

describe('an outfit', () => {
  it('is what one looks like and nothing else, and every choice of it is put on again', () => {
    const now = wear({ ...hero, scale: 0.5 } as Model, FULL)
    expect(outfitOf(now)).toEqual(FULL)
    expect(OutfitSchema.parse(JSON.parse(JSON.stringify(outfitOf(now))))).toEqual(FULL)
    const { skin: ref, ...on } = FULL
    expect(wear(hero, mend(FULL, STOCK)!.outfit)).toEqual({ ...hero, ref, ...on })
    // (and the hero himself goes through a save with it)
    expect(ModelSchema.parse(JSON.parse(JSON.stringify(now)))).toMatchObject({ ref, ...on })
  })

  it('has its patches where the clothes have a place for them; what is no patch is none', () => {
    const now = wear(hero, SEWN)
    expect(mend(JSON.parse(JSON.stringify(outfitOf(now))) as Outfit, STOCK)).toEqual({ outfit: SEWN, whole: true })
    expect(ModelSchema.parse(JSON.parse(JSON.stringify(now)))).toMatchObject({ clothing: SEWN.clothing })
    const { chestPatch, backPatch } = SEWN.clothing
    expect(mend({ skin: 'villagers:iriska', clothing: { chestPatch, backPatch } }, STOCK)).toMatchObject({ outfit: { clothing: { chestPatch } }, whole: false })
    expect(mend({ skin: 'player:boy', clothing: { chestPatch: { ...chestPatch, pattern: 'own:0' } } }, STOCK)).toMatchObject({
      outfit: { clothing: {} },
      whole: false,
    })
  })

  it('has the head of another if the body takes it; one it does not take gives way to its own, and it is said', () => {
    const mix = { ...FULL, skin: 'player:curly', head: 'player:professor' }
    expect(outfitOf(wear(hero, mix))).toEqual(mix)
    expect(mend({ ...mix, palette: {}, clothing: {}, wear: {} }, STOCK)).toMatchObject({ outfit: { head: 'player:professor' }, whole: true })
    for (const head of ['player:gone', 'villagers:iriska', 7]) {
      const got = mend({ skin: 'player:boy', head }, STOCK)!
      expect([got.outfit.head, got.whole], String(head)).toEqual([undefined, false])
    }
  })

  it('of an animal has no headband with ears, and no weave in the fur', () => {
    const odd = { skin: 'villagers:gvozdik', clothing: { s: { quality: 'mythical', color: '#112233' } }, wear: { hat: 'worn:ears_headband' } }
    expect(mend(odd, STOCK)).toMatchObject({ outfit: { clothing: {}, wear: {} }, whole: false })
  })

  it('whose body is gone is worn on the first there is, in what fits it', () => {
    const { outfit, whole } = mend({ ...FULL, skin: 'mod:gone' }, STOCK)!
    expect(outfit).toEqual(FULL)
    expect(whole).toBe(false)
    expect(mend(FULL, { ...STOCK, looks: [] })).toBeNull()
  })

  it('loses what is broken, unknown or has no place there, and says so', () => {
    const odd = {
      skin: 'player:maggie',
      palette: { h: 'red', t: '#112233', '?': '#112233', H: '#112233' },
      clothing: {
        t: { quality: 'shiny', color: '#112233' },
        u: { quality: 'normal', color: '#112233', weave: 'rib' },
        nowhere: { quality: 'normal', color: '#112233' },
      },
      wear: { hat: 'worn:beret', glasses: 'worn:gone', bag: 'worn:beret', wrap: 'wardrobe:neck_scarf_cozy', neck: 'worn:bow' },
    }
    expect(mend(odd, STOCK)).toEqual({
      outfit: {
        skin: 'player:maggie',
        palette: { t: '#112233' },
        clothing: { u: { quality: 'normal', color: '#112233', weave: 'rib' } },
        wear: { wrap: 'wardrobe:neck_scarf_cozy' },
      },
      whole: false,
    })
    for (const junk of [{}, { skin: 7, palette: null, clothing: [], wear: 'hat' }]) expect(mend(junk, STOCK)!.outfit.skin).toBe('player:boy')
    expect(mend({ skin: 'player:boy' }, STOCK)!.whole).toBe(true)
  })
})

describe('the outfits kept', () => {
  const list = (n: number) => Array.from({ length: n }).reduce<readonly Kept[]>((all) => put(all, FULL, 8), [])

  it('are so many and no more, each with a number of its own', () => {
    expect(list(8).map((k) => k.id)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(list(9)).toHaveLength(8)
    expect(put(drop(list(3), 2), FULL, 8).map((k) => k.id)).toEqual([1, 3, 2])
  })

  it('are written over in their place, named and thrown away; the list before stays as it was', () => {
    const before = rename(list(2), 2, 'Для дождя')
    const other = { ...FULL, skin: 'player:curly' }
    const after = put(before, other, 8, 2)
    expect(after).toEqual([
      { id: 1, name: '', outfit: FULL },
      { id: 2, name: 'Для дождя', outfit: other },
    ])
    expect(before[1]!.outfit).toEqual(FULL)
    expect(rename(after, 1, 'я'.repeat(99))[0]!.name).toHaveLength(NAME_LENGTH)
    expect(drop(after, 1).map((k) => k.id)).toEqual([2])
  })

  it('go through a save as they are; what is no closet does not pass', () => {
    const data = { outfits: rename(list(2), 1, 'Праздник'), colors: ['#123456'] }
    expect(ClosetSchema.parse(JSON.parse(JSON.stringify(data)))).toEqual(data)
    expect(ClosetSchema.safeParse({ outfits: [{ id: 1, name: '', outfit: { skin: 'player:boy', palette: { h: 'red' } } }], colors: [] }).success).toBe(false)
  })
})

describe('the code of an outfit', () => {
  const read = (text: string) => {
    const got = decode(text)
    return typeof got === 'string' ? got : mend(got, STOCK)
  }

  it('is a short line that gives the same outfit back, among other words too', () => {
    const code = encode(FULL)
    expect(code).toMatch(/^LOOK2-[\w-]+$/)
    expect(encode({ skin: 'player:boy', palette: { h: '#8fd3c0', s: '#e8b896' }, clothing: {}, wear: { hat: 'worn:beret' } }).length).toBeLessThan(110)
    expect(read(code)).toEqual({ outfit: FULL, whole: true })
    expect(read(`Смотри, какой я: ${code}! Try it`)).toEqual({ outfit: FULL, whole: true })
    expect(read(`${code.slice(0, 30)}\n  ${code.slice(30)}`)).toEqual({ outfit: FULL, whole: true })
  })

  it('knows whose head it is and how large the patterns are', () => {
    const mix: Outfit = {
      skin: 'player:curly',
      head: 'player:professor',
      palette: {},
      clothing: { t: { quality: 'patterned', color: '#112233', pattern: 'stars', size: 'large' } },
      wear: {},
    }
    expect(read(encode(mix))).toEqual({ outfit: mix, whole: true })
  })

  it('has the patches with their patterns in it', () => {
    expect(read(encode(SEWN))).toEqual({ outfit: SEWN, whole: true })
  })

  it('of a game from before heads were chosen is read as it was', () => {
    expect(read(OLD)).toEqual({ outfit: FULL, whole: true })
  })

  it('made by 0.99.0 is read, and says what that game kept of the same hero', () => {
    const { code, closet, hero: sent } = released
    // (a scarf had no place on that body, and was not kept)
    expect((decode(code) as Outfit).wear).toEqual(sent.wear)
    expect(mend(decode(code) as Outfit, STOCK)).toEqual({ outfit: closet.data.outfits[0]!.outfit, whole: false })
  })

  it('is the same whatever order things were put on in', () => {
    const turned = { ...FULL, palette: Object.fromEntries(Object.entries(FULL.palette).reverse()) }
    expect(encode(turned)).toBe(encode(FULL))
  })

  it('cut short, with a letter changed, or no code at all, is nothing', () => {
    const code = encode(FULL)
    for (let i = 0; i < code.length; i++) expect(decode(code.slice(0, i))).toBe('broken')
    for (let i = 6; i < code.length; i++) expect(decode(code.slice(0, i) + (code[i] === 'A' ? 'B' : 'A') + code.slice(i + 1)), String(i)).toBe('broken')
    for (const text of ['', 'привет', 'LOOK1-', 'LOOK1-____', '{"skin":"player:boy"}', '\0', 'LOOK1-' + 'A'.repeat(1e5)]) expect(decode(text)).toBe('broken')
  })

  it('of a game newer than this one is known for that', () => {
    expect(decode(encode(FULL).replace('LOOK2', 'LOOK3'))).toBe('newer')
  })
})
