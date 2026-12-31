/** Dressing the character: what a choice changes, what each body lets one change, somebody at random. */
import { describe, expect, it } from 'vitest'
import { DYE_CHANNELS } from '../../../src/engine/models/defs'
import { dyeRules } from '../../../src/engine/models/skinDye'
import { anyone, changeOf, finish, finishOf, slotDyed, wear, worn, type Model } from '../../../src/plugins/wardrobe/dress'
import { PAGES, sectionsOf } from '../../../src/plugins/wardrobe/options'
import { bodyIn, LOOKS, MODELS, OPTIONS, THINGS } from './choices'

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

describe('bodies', () => {
  it('each offers the channels it has and the places it has for things, no others', () => {
    const offered = Object.fromEntries(
      LOOKS.map(({ skin }) => [skin, PAGES.flatMap((p) => sectionsOf(p.id, bodyIn(skin)).map((s) => s.channel ?? s.id)).join(' ')]),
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
      const now = wear({ ...hero, wear: { hat: 'worn:beret' } }, anyone(OPTIONS, bodyIn, chances(seed * 7919), 0.5))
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
    expect(anyone(OPTIONS, bodyIn, () => 0, 0).wear).toEqual({})
    expect(Object.keys(anyone(OPTIONS, bodyIn, () => 0, 1).wear!)).toEqual(['hat', 'glasses', 'wrap', 'bag'])
  })
})
