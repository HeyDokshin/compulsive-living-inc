/** Dressing the character: what a choice changes, what each body lets one change, somebody at random. */
import { describe, expect, it } from 'vitest'
import { DYE_CHANNELS } from '../../../src/engine/models/defs'
import { dyeRules } from '../../../src/engine/models/skinDye'
import { anyone } from '../../../src/plugins/wardrobe/dice'
import { changeOf, finish, finishOf, fitted, pictured, slotDyed, wear, worn, type Model } from '../../../src/plugins/wardrobe/dress'
import { PAGES, PARTS, sectionsOf, type Part } from '../../../src/plugins/wardrobe/pages'
import { bodyIn, LOOKS, MODELS, OPTIONS, STOCK, THINGS } from './choices'

const hero = { shape: 'rig', ref: 'core:chibi', skin: 'player:boy' } as unknown as Model
const look = (id: string) => LOOKS.find((o) => o.id === `wardrobe:${id}`)!
const thing = (id: string) => THINGS.find((o) => o.id === id)!
const shirt = { color: 't', cloth: 't', own: '#8ab3dc' }

describe('dressing', () => {
  it('another body comes as it was made: no colour, cloth or thing of the one before', () => {
    const dressed = wear(hero, { palette: { h: '#ff0000' }, clothing: { t: { quality: 'mythical', color: '#00ff00' } }, wear: { hat: 'worn:beret' } })
    expect(dressed).toMatchObject({ skin: 'player:boy', palette: { h: '#ff0000' }, wear: { hat: 'worn:beret' } })
    expect(wear(dressed, changeOf(look('look_sunny')))).toEqual({ ...hero, skin: 'player:curly', palette: {}, clothing: {}, wear: {} })
    expect(hero.palette).toBeUndefined() // (the one given stays: it can be taken back)
  })

  it('a thing takes the place of what was there: a bow that of a scarf', () => {
    const scarf = wear(hero, changeOf(thing('wardrobe:scarf_cozy')))
    const bow = wear(wear(scarf, changeOf(thing('wardrobe:headwear_beret'))), changeOf(thing('wardrobe:scarf_bow')))
    expect(scarf.wear).toEqual({ wrap: 'wardrobe:neck_scarf_cozy' })
    expect(bow.wear).toEqual({ hat: 'worn:beret', neck: 'worn:bow' })
    expect(wear(bow, changeOf(thing('wardrobe:scarf_none'))).wear).toEqual({ hat: 'worn:beret' })
  })

  it('knows what is on', () => {
    const now = wear(hero, changeOf(thing('wardrobe:scarf_cozy')))
    expect(LOOKS.filter((o) => worn(now, o)).map((o) => o.id)).toEqual(['wardrobe:look_hero'])
    expect(THINGS.filter((o) => worn(now, o)).map((o) => o.id)).toEqual([
      'wardrobe:headwear_none',
      'wardrobe:eyewear_none',
      'wardrobe:scarf_cozy',
      'wardrobe:pack_none',
    ])
  })

  it('a colour is only a colour; a cloth is a finish as well; one’s own colour is nothing at all', () => {
    const red = wear(hero, finish(shirt, { quality: 'normal', color: '#ff0000' }))
    expect([red.palette, red.clothing]).toEqual([{ t: '#ff0000' }, {}])
    expect(finishOf(red, shirt)).toEqual({ quality: 'normal', color: '#ff0000' })
    const ribbed = wear(red, finish(shirt, { quality: 'normal', color: '#ff0000', weave: 'rib' }))
    expect(ribbed.clothing).toEqual({ t: { quality: 'normal', color: '#ff0000', weave: 'rib' } })
    const own = wear(ribbed, finish(shirt, { quality: 'normal', color: '#8AB3DC' }))
    expect([own.palette, own.clothing, finishOf(own, shirt)]).toEqual([{}, {}, undefined])
    expect(wear(ribbed, finish(shirt))).toEqual(own)
  })

  it('a thing is dyed by the letter of its slot, its cloth goes by the slot', () => {
    const f = { quality: 'patterned', pattern: 'dots', color: '#112233' } as const
    expect(finish(slotDyed('hat', '#ffffff'), f)).toEqual({ palette: { H: '#112233' }, clothing: { hat: f } })
  })
})

describe('what is not seen', () => {
  const HATTED: Model = {
    ...hero,
    skin: 'player:maggie',
    palette: { h: '#112233', H: '#112233' },
    clothing: { hat: { quality: 'mythical', color: '#112233' } },
    wear: { hat: 'worn:beret', bag: 'worn:backpack' },
  }

  it('a thing the body has no place for goes, with its colour and cloth', () => {
    expect(fitted(HATTED, bodyIn('player:maggie'))).toEqual({ ...HATTED, palette: { h: '#112233' }, clothing: {}, wear: { bag: 'worn:backpack' } })
    expect(fitted({ ...HATTED, skin: 'player:boy' }, bodyIn('player:boy'))).toEqual({ ...HATTED, skin: 'player:boy' })
  })

  it('a picture is the same whatever changes outside it', () => {
    const shoes = wear(HATTED, { palette: { o: '#445566', N: '#445566' } })
    expect(pictured(shoes, 'face')).toEqual(pictured(HATTED, 'face'))
    expect(pictured(shoes, 'whole').palette).toEqual({ h: '#112233', H: '#112233', o: '#445566' })
    expect(pictured(HATTED, 'face')).toEqual({ ...HATTED })
  })
})

describe('bodies', () => {
  it('no page is without a section on some body', () => {
    for (const { id } of PAGES) for (const { skin } of LOOKS) expect(sectionsOf(id, bodyIn(skin)).length, `${id} ${skin}`).toBeGreaterThan(0)
  })

  it('each offers the channels it has and the places it has for things, no others', () => {
    const offered = Object.fromEntries(
      LOOKS.map(({ skin }) => [
        skin,
        PARTS.slice(1)
          .flatMap((p) => sectionsOf(p, bodyIn(skin)).map((s) => ('channel' in s ? s.channel : s.id)))
          .join(' '),
      ]),
    )
    expect(offered).toEqual({
      'player:boy': 'h s e t p o hat glasses neck bag',
      'player:professor': 'h s e t u p o hat neck bag',
      'player:maggie': 'h s e t u p o a glasses neck bag',
      'player:sailor': 'h s e t u p o a glasses neck bag',
      'player:curly': 'h s e t u o a hat glasses bag',
    })
  })

  it('every channel offered dyes something of the picture, and no channel of a body is left out', () => {
    for (const { skin } of LOOKS) {
      const def = MODELS.get(skin)!.skinned!
      const channels = Object.keys(bodyIn(skin).colors).filter((c) => c !== 'e')
      const palette = Object.fromEntries(DYE_CHANNELS.map((c) => [c, '#123456']))
      expect(
        dyeRules(def, palette)
          .map((r) => r.channel)
          .sort(),
        skin,
      ).toEqual(channels.sort())
      expect(sectionsOf('face', bodyIn(skin)).concat(sectionsOf('clothes', bodyIn(skin))).length, skin).toBe(channels.length + 1)
    }
  })

  it('every thing has a model with the letter of its slot; every colour is offered somewhere', () => {
    for (const o of THINGS) if (o.model) expect(MODELS.get(o.model)?.palette?.[slotDyed(o.slot, '').color], o.id).toMatch(/^#/)
    const channels = new Set(LOOKS.flatMap(({ skin }) => Object.keys(bodyIn(skin).colors)))
    expect(OPTIONS.filter((o) => o.kind === 'color' && !channels.has(o.channel))).toEqual([])
  })
})

describe('somebody at random', () => {
  /** A row of chances, the same each time. */
  const chances = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

  it('is always a ready-made body, in colours it has, with things there is a place for', () => {
    const seen = new Set<string>()
    for (let seed = 1; seed <= 300; seed++) {
      const now = wear({ ...hero, wear: { hat: 'worn:beret' } }, anyone({ stock: STOCK, now: hero, random: chances(seed * 7919), things: 0.5 }))
      const body = bodyIn(now.skin!)
      expect(MODELS.get(now.skin!)?.skinned, now.skin).toBeDefined()
      expect(Object.keys(now.palette!).sort()).toEqual(Object.keys(body.colors).sort())
      for (const slot of Object.keys(now.wear!)) expect(body.slots, now.skin).toContain(slot)
      expect(now.wear).not.toMatchObject({ wrap: expect.anything(), neck: expect.anything() })
      seen.add(now.skin!)
    }
    expect(seen.size).toBe(LOOKS.length)
  })

  it('has as many things on as asked for', () => {
    expect(anyone({ stock: STOCK, now: hero, random: () => 0, things: 0 }).wear).toEqual({})
    expect(Object.keys(anyone({ stock: STOCK, now: hero, random: () => 0, things: 1 }).wear!)).toEqual(['hat', 'glasses', 'wrap', 'bag'])
  })

  /** Dressed in something of every part. */
  const DRESSED = wear(hero, {
    palette: { h: '#010101', t: '#020202', H: '#030303' },
    clothing: { p: { quality: 'mythical', color: '#040404' }, hat: { quality: 'whimsical', color: '#030303' } },
    wear: { hat: 'worn:beret', glasses: 'worn:loupe' },
  })
  const rolls = (locked: Part[], now = DRESSED) =>
    Array.from({ length: 80 }, (_, i) =>
      fitted(wear(now, anyone({ stock: STOCK, now, random: chances((i + 1) * 7919), things: 0.5, locked: new Set(locked) })), bodyIn('player:boy')),
    )

  it('leaves the body alone when that is locked, and the rest is another', () => {
    const got = rolls(['me'])
    expect(new Set(got.map((m) => m.skin))).toEqual(new Set(['player:boy']))
    expect(new Set(got.map((m) => m.palette!.h)).size).toBeGreaterThan(3)
  })

  it('leaves a locked face as it is seen, on another body too', () => {
    const own = bodyIn('player:boy').colors
    const got = rolls(['face'])
    expect(new Set(got.map((m) => m.skin)).size).toBeGreaterThan(2)
    for (const m of got) {
      const { colors } = bodyIn(m.skin!)
      expect({ h: m.palette!.h, s: m.palette!.s ?? colors.s, e: m.palette!.e ?? colors.e }).toEqual({ h: '#010101', s: own.s, e: own.e })
    }
  })

  it('leaves locked clothes and things, and takes only a body with a place for them', () => {
    for (const m of rolls(['clothes'])) {
      expect(m.palette!.t).toBe('#020202')
      expect(m.clothing).toEqual({ p: DRESSED.clothing!.p })
    }
    for (const m of rolls(['things'])) {
      expect(m.wear).toEqual(DRESSED.wear)
      expect([m.palette!.H, m.clothing!.hat]).toEqual(['#030303', DRESSED.clothing!.hat])
      expect(['player:boy', 'player:curly']).toContain(m.skin)
    }
  })

  it('with everything locked changes nothing', () => {
    for (const m of rolls([...PARTS])) expect(m).toEqual(DRESSED)
  })
})
