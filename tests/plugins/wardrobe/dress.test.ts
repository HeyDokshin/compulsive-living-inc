/** Dressing the character: what a choice changes, what each body lets one change, somebody at random. */
import { describe, expect, it } from 'vitest'
import { DYE_CHANNELS, WEAR } from '../../../src/engine/models/defs'
import { dyeRules } from '../../../src/engine/models/skinDye'
import { anyone } from '../../../src/plugins/wardrobe/dice'
import { bodyDyed, changeOf, finish, finishOf, fitted, pictured, remade, slotDyed, wear, worn, type Model } from '../../../src/plugins/wardrobe/dress'
import { PLACES } from '../../../src/plugins/wardrobe/options'
import { mend, outfitOf } from '../../../src/plugins/wardrobe/outfit'
import { PAGES, PARTS, partOf, sectionsOf, type Part } from '../../../src/plugins/wardrobe/pages'
import { bodyIn, LOOKS, MODELS, OPTIONS, STOCK, THINGS } from './choices'

const hero = { shape: 'skinned', ref: 'player:boy' } as unknown as Model
const look = (id: string) => LOOKS.find((o) => o.id === `wardrobe:${id}`)!
const thing = (id: string) => THINGS.find((o) => o.id === id)!
const puts = (o: Parameters<typeof changeOf>[0]) => changeOf(o, STOCK)
const shirt = { color: 't', cloth: 't', own: '#8ab3dc' }

describe('dressing', () => {
  it('another body comes as it was made: no colour, cloth or thing of the one before', () => {
    const dressed = wear(hero, { palette: { h: '#ff0000' }, clothing: { t: { quality: 'mythical', color: '#00ff00' } }, wear: { hat: 'worn:beret' } })
    expect(dressed).toMatchObject({ ref: 'player:boy', palette: { h: '#ff0000' }, wear: { hat: 'worn:beret' } })
    expect(wear(dressed, puts(look('look_sunny')))).toEqual({ ...hero, ref: 'player:curly', palette: {}, clothing: {}, wear: {} })
    expect(hero.palette).toBeUndefined() // (the one given stays: it can be taken back)
  })

  it('a thing takes the place of what was there: a bow that of a scarf', () => {
    const scarf = wear(hero, puts(thing('wardrobe:scarf_cozy')))
    const bow = wear(wear(scarf, puts(thing('wardrobe:headwear_beret'))), puts(thing('wardrobe:scarf_bow')))
    expect(scarf.wear).toEqual({ wrap: 'wardrobe:neck_scarf_cozy' })
    expect(bow.wear).toEqual({ hat: 'worn:beret', neck: 'worn:bow' })
    expect(wear(bow, puts(thing('wardrobe:scarf_none'))).wear).toEqual({ hat: 'worn:beret' })
  })

  it('knows what is on', () => {
    const now = wear(hero, puts(thing('wardrobe:scarf_cozy')))
    expect(LOOKS.filter((o) => worn(now, o)).map((o) => o.id)).toEqual(['wardrobe:look_hero'])
    expect(THINGS.filter((o) => worn(now, o)).map((o) => o.id)).toEqual([
      'wardrobe:headwear_none',
      'wardrobe:eyewear_none',
      'wardrobe:ears_none',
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
    ref: 'player:maggie',
    palette: { h: '#112233', H: '#112233' },
    clothing: { hat: { quality: 'mythical', color: '#112233' } },
    wear: { hat: 'worn:beret', bag: 'worn:backpack' },
  }

  it('a thing the body has no place for goes, with its colour and cloth', () => {
    expect(fitted(HATTED, bodyIn('player:maggie'))).toEqual({ ...HATTED, palette: { h: '#112233' }, clothing: {}, wear: { bag: 'worn:backpack' } })
    expect(fitted({ ...HATTED, ref: 'player:boy' }, bodyIn('player:boy'))).toEqual({ ...HATTED, ref: 'player:boy' })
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
        (['face', 'clothes', 'things'] as const).flatMap((p) => sectionsOf(p, bodyIn(skin)).map((s) => ('channel' in s ? s.channel : s.id))).join(' '),
      ]),
    )
    expect(offered).toEqual({
      'player:boy': 'head colors eyes brows marks cut t p o patch hat glasses ears neck bag',
      'player:professor': 'head colors eyes brows marks cut t u p o patch hat ears neck bag',
      'player:maggie': 'head colors eyes brows marks cut t u p o a patch glasses ears neck bag',
      'player:sailor': 'head colors eyes brows marks cut t u p o a patch glasses ears neck bag',
      'player:curly': 'head colors eyes brows marks cut t u o a patch hat glasses ears bag',
      'villagers:iriska': 'head colors eyes brows marks cut t u a patch glasses ears bag',
      'villagers:bublik': 'head colors eyes brows marks cut t u p o patch hat ears neck bag',
      'villagers:gvozdik': 'head colors eyes brows marks cut t u p o patch hat glasses ears neck bag',
      'villagers:klever': 'head colors eyes brows marks cut t u p o patch glasses ears neck bag',
      'villagers:klyaksa': 'head colors eyes brows marks cut t u o a patch glasses neck bag',
      'villagers:ponchik': 'head colors eyes brows marks cut t a patch glasses ears neck bag',
      'villagers:zefirka': 'head colors eyes brows marks cut t u o patch hat glasses ears neck bag',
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
      // (each is on one page: with the clothes, or with the face)
      const onClothes = sectionsOf('clothes', bodyIn(skin)).flatMap((s) => ('channel' in s ? [s.channel] : []))
      expect(onClothes.sort(), skin).toEqual(channels.filter((c) => partOf(c, bodyIn(skin)) === 'clothes').sort())
    }
  })

  it('every slot there is has a place, one and no more, on a page of its own', () => {
    expect(PLACES.flat().sort()).toEqual(Object.keys(WEAR).sort())
    const sections = PAGES.flatMap((p) => p.sections.flatMap((s) => (s.kind === 'things' ? [s.slots] : [])))
    expect(sections).toEqual(PLACES)
  })

  it('every thing has a model with the letter of its slot; every colour is offered somewhere', () => {
    for (const o of THINGS) if (o.model) expect(MODELS.get(o.model)?.palette?.[slotDyed(o.slot, '').color], o.id).toMatch(/^#/)
    const channels = new Set([...LOOKS.flatMap(({ skin }) => Object.keys(bodyIn(skin).colors)), 'patch', 'mark'])
    expect(OPTIONS.filter((o) => o.kind === 'color' && !channels.has(o.channel))).toEqual([])
  })
})

describe('a head and clothes chosen apart', () => {
  const dyed: Model = {
    ...hero,
    palette: { h: '#010101', t: '#020202', N: '#030303' },
    clothing: { t: { quality: 'mythical', color: '#020202' } },
    wear: { neck: 'worn:bow', hat: 'worn:beret' },
  }
  const mixed = wear(hero, { skin: 'player:maggie', head: 'player:boy' })
  const to = (now: Model, what: { skin?: string; head?: string }) => {
    const next = wear(now, remade(now, what, STOCK))
    return fitted(next, bodyIn(next.ref!, next.head))
  }

  it('another head comes with its own colours but for those chosen; the clothes and things stay', () => {
    const next = to(dyed, { head: 'player:professor' })
    expect(next).toMatchObject({ ref: 'player:boy', head: 'player:professor', palette: dyed.palette, clothing: dyed.clothing, wear: dyed.wear })
    // (a sailor has a hat of his own in place of one put on)
    expect(to(dyed, { head: 'player:sailor' }).wear).toEqual({ neck: 'worn:bow' })
    expect(to(next, { head: 'player:boy' })).toEqual(dyed)
  })

  it('other clothes come in their own colours; the face stays as it is, and so do the things there is a place for', () => {
    const next = to(dyed, { skin: 'player:curly' })
    expect(next).toEqual({ ...hero, ref: 'player:curly', head: 'player:boy', palette: { h: '#010101' }, clothing: {}, wear: { hat: 'worn:beret' } })
    // (whose head it was: nobody is mixed any more)
    expect(to(next, { skin: 'player:boy' }).head).toBeUndefined()
  })

  it('a head the new body does not take gives way to that one’s own', () => {
    const fussy = { ...STOCK, headsOf: (skin: string) => (skin === 'player:curly' ? [skin] : STOCK.headsOf(skin)) }
    expect(remade(mixed, { skin: 'player:curly' }, fussy)).toMatchObject({ skin: 'player:curly', head: undefined })
    expect(remade(mixed, { skin: 'player:sailor' }, fussy)).toMatchObject({ skin: 'player:sailor', head: 'player:boy' })
    const [deer, badger] = ['villagers:klever', 'villagers:bublik']
    expect(STOCK.headsOf(deer)).not.toContain(badger)
    expect(to({ ...hero, ref: 'villagers:iriska', head: badger }, { skin: deer })).toMatchObject({ ref: deer })
    expect(to({ ...hero, ref: 'villagers:iriska', head: badger }, { skin: deer }).head).toBeUndefined()
  })

  it('has the places and the channels of both, the hat of the one and the scarf of the other', () => {
    expect(bodyIn('player:curly', 'player:sailor').from).toEqual({
      e: 'player:sailor',
      b: 'player:sailor',
      h: 'player:sailor',
      s: 'player:sailor',
      a: 'player:sailor',
      t: 'player:curly',
      u: 'player:curly',
      o: 'player:curly',
    })
    expect(bodyIn('player:curly', 'player:sailor').slots).toEqual(['glasses', 'ears', 'bag', 'back'])
    expect(bodyIn('player:maggie', 'player:boy').colors.a).toBeUndefined()
    // (the paws of the fox are not the bear's)
    expect(bodyIn('villagers:iriska', 'villagers:gvozdik').from).toMatchObject({ s: 'villagers:gvozdik', d: 'villagers:iriska' })
  })

  it('a ready-made look is on only with its own head', () => {
    expect(LOOKS.filter((o) => worn(mixed, o))).toEqual([])
    expect(worn(hero, look('look_hero'))).toBe(true)
  })

  it('animals come in the colours the content says, and as it was made is that', () => {
    const fox = wear(hero, puts(look('look_fox')))
    expect(fox.palette).toEqual(look('look_fox').palette)
    const coat = bodyDyed('s', bodyIn('villagers:iriska'))
    expect(finishOf(fox, coat)).toBeUndefined()
    const red = wear(fox, finish(coat, { quality: 'normal', color: '#aa0000' }))
    expect(finishOf(red, coat)?.color).toBe('#aa0000')
    expect(wear(red, finish(coat))).toEqual(fox)
    // (in the very colour of the file there is no dye, and that is a choice too)
    const wild = wear(fox, finish(coat, { quality: 'normal', color: coat.file! }))
    expect([wild.palette!.s, finishOf(wild, coat)?.color]).toEqual([undefined, coat.file])
  })
})

describe('a patch', () => {
  const chest = { quality: 'patterned', color: '#112233', pattern: 'hearts' } as const
  const back = { ...chest, color: '#445566' }
  const sewn = wear(hero, { clothing: { chestPatch: chest, backPatch: back } })
  const after = (what: { skin?: string; head?: string }) => {
    const next = wear(sewn, remade(sewn, what, STOCK))
    return fitted(next, bodyIn(next.ref!, next.head))
  }

  it('has a place on the clothes of everybody, behind too but for the fox, whose back is bare', () => {
    for (const { skin } of LOOKS) expect(bodyIn(skin).patches, skin).toEqual(skin === 'villagers:iriska' ? ['chestPatch'] : ['chestPatch', 'backPatch'])
    // (it is sewn on the clothes, whoever's head is over them)
    expect(bodyIn('villagers:iriska', 'villagers:zefirka').patches).toEqual(['chestPatch'])
  })

  it('stays under another head and on other clothes, where they have a place; a whole other look comes without', () => {
    expect(after({ head: 'player:curly' }).clothing).toEqual(sewn.clothing)
    expect(after({ skin: 'player:sailor' }).clothing).toEqual(sewn.clothing)
    expect(after({ skin: 'villagers:iriska' }).clothing).toEqual({ chestPatch: chest })
    expect(wear(sewn, puts(look('look_sunny'))).clothing).toEqual({})
  })

  it('is in the pictures it is seen in', () => {
    const seen = (of: Parameters<typeof pictured>[1]) => Object.keys(pictured(sewn, of).clothing!)
    expect([seen('face'), seen('bust'), seen('whole'), seen('back')]).toEqual([[], ['chestPatch'], ['chestPatch'], ['backPatch']])
  })
})

describe('somebody at random', () => {
  /** A row of chances, the same each time. */
  const chances = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647

  it('is always a ready-made body, in colours it has, with things there is a place for', () => {
    const seen = new Set<string>()
    let mixes = 0
    for (let seed = 1; seed <= 300; seed++) {
      const now = wear({ ...hero, wear: { hat: 'worn:beret' } }, anyone({ stock: STOCK, now: hero, random: chances(seed * 7919), things: 0.5 }))
      const body = bodyIn(now.ref!, now.head)
      expect(STOCK.headsOf(now.ref!)).toContain(now.head ?? now.ref)
      mixes += now.head ? 1 : 0
      expect(MODELS.get(now.ref!)?.skinned, now.ref).toBeDefined()
      expect(Object.keys(now.palette!).sort()).toEqual(
        Object.keys(body.colors)
          .filter((c) => c !== 'b') // (brows are of the hair)
          .sort(),
      )
      for (const slot of Object.keys(now.wear!)) expect(body.slots, now.ref).toContain(slot)
      for (const place of PLACES) expect(place.filter((slot) => now.wear![slot]).length).toBeLessThan(2)
      if (body.kind === 'animals') expect(now.wear!.hat).not.toBe('worn:ears_headband')
      seen.add(now.ref!)
    }
    expect(seen.size).toBe(LOOKS.length)
    expect(mixes).toBeGreaterThan(150)
  })

  it('has as many things on as asked for', () => {
    expect(anyone({ stock: STOCK, now: hero, random: () => 0, things: 0 }).wear).toEqual({})
    expect(Object.keys(anyone({ stock: STOCK, now: hero, random: () => 0, things: 1 }).wear!)).toEqual(['hat', 'glasses', 'ears', 'wrap', 'bag'])
  })

  /** Dressed in something of every part. */
  const DRESSED = wear(hero, {
    palette: { h: '#010101', t: '#020202', H: '#030303' },
    clothing: {
      p: { quality: 'mythical', color: '#040404' },
      hat: { quality: 'whimsical', color: '#030303' },
      backPatch: { quality: 'patterned', color: '#050505', pattern: 'stars' },
    },
    wear: { hat: 'worn:beret', glasses: 'worn:loupe' },
  })
  const rolls = (locked: Part[], now = DRESSED) =>
    Array.from({ length: 80 }, (_, i) => {
      const model = wear(now, anyone({ stock: STOCK, now, random: chances((i + 1) * 7919), things: 0.5, locked: new Set(locked) }))
      return fitted(model, bodyIn(model.ref!, model.head))
    })
  const headOf = (m: Model) => m.head ?? m.ref

  it('leaves a locked face as it is seen, head and all, in the clothes of another too', () => {
    const own = bodyIn('player:boy').colors
    const got = rolls(['face'])
    expect(new Set(got.map(headOf))).toEqual(new Set(['player:boy']))
    expect(new Set(got.map((m) => m.ref)).size).toBeGreaterThan(2)
    for (const m of got) {
      const { colors } = bodyIn(m.ref!, m.head)
      expect({ h: m.palette!.h, s: m.palette!.s ?? colors.s, e: m.palette!.e ?? colors.e }).toEqual({ h: '#010101', s: own.s, e: own.e })
    }
    expect(new Set(got.map((m) => m.palette!.t)).size).toBeGreaterThan(3)
  })

  it('leaves locked clothes as they are, under another head', () => {
    const got = rolls(['clothes'])
    expect(new Set(got.map(headOf)).size).toBeGreaterThan(2)
    for (const m of got) {
      expect([m.ref, m.palette!.t]).toEqual(['player:boy', '#020202'])
      expect(m.clothing).toEqual({ p: DRESSED.clothing!.p, backPatch: DRESSED.clothing!.backPatch })
    }
  })

  it('leaves locked things, and takes only those with a place for them', () => {
    const got = rolls(['things'])
    for (const m of got) {
      expect(m.wear).toEqual(DRESSED.wear)
      expect([m.palette!.H, m.clothing!.hat]).toEqual(['#030303', DRESSED.clothing!.hat])
    }
    expect(new Set(got.map((m) => m.ref)).size).toBeGreaterThan(3)
  })

  it('gives a locked thing to nobody it is not for: no animal has a second pair of ears', () => {
    const eared = wear(DRESSED, puts(thing('wardrobe:headwear_ears')))
    const got = rolls(['things'], eared)
    for (const m of got) {
      expect(m.wear).toEqual(eared.wear)
      expect(bodyIn(m.ref!, m.head).kind).toBe('people')
      expect(mend(outfitOf(m), STOCK)).toEqual({ outfit: outfitOf(m), whole: true })
    }
    expect(new Set(got.map((m) => m.ref)).size).toBeGreaterThan(1)
  })

  it('with everything locked changes nothing, of a mixed one neither', () => {
    for (const m of rolls([...PARTS])) expect(m).toEqual(DRESSED)
    const mix = { ...DRESSED, head: 'player:curly' }
    for (const m of rolls([...PARTS], mix)) expect(m).toEqual(mix)
  })
})
