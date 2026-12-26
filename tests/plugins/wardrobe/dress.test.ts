/** Dressing the character: what a choice changes, a ready-made body taken apart into pieces, a look at random. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { anyone, changeOf, pieces, wear, worn, type Model } from '../../../src/plugins/wardrobe/dress'
import { PAGES, type WardrobeOption } from '../../../src/plugins/wardrobe/options'

const OPTIONS = JSON5.parse(readFileSync(new URL('../../../content/wardrobe/wardrobe.options.json5', import.meta.url), 'utf8')) as WardrobeOption[]
const option = (id: string) => OPTIONS.find((o) => o.id === `wardrobe:${id}`)!
const hero = { shape: 'rig', ref: 'core:chibi', skin: 'player:boy' } as unknown as Model

describe('dressing', () => {
  it('a piece chosen for a ready-made body leaves them who they are, put together from pieces', () => {
    const now = wear(pieces(hero, OPTIONS), changeOf(option('hair_bob')))
    expect(now.skin).toBe('')
    expect(now.parts).toMatchObject({ head: 'core:chibi_head_bob', top: 'wardrobe:top_turtleneck' })
    expect(now.palette?.h).toBe('#523426')
    expect(hero.parts).toBeUndefined() // (the one given stays: it can be taken back)
  })

  it('knows what is on', () => {
    const now = wear(pieces(hero, OPTIONS), changeOf(option('hair_bob')))
    expect(OPTIONS.filter((o) => o.part === 'head' && worn(now, o)).map((o) => o.id)).toEqual(['wardrobe:hair_bob'])
    expect(OPTIONS.filter((o) => o.kind === 'look' && worn(hero, o)).map((o) => o.id)).toEqual(['wardrobe:look_hero'])
    expect(OPTIONS.filter((o) => o.kind === 'look' && worn(now, o)).map((o) => o.id)).toEqual(['wardrobe:look_own'])
    // the head's own face, where nothing was chosen
    expect(worn({ ...hero, face: undefined } as Model, option('brows_on'))).toBe(true)
  })

  it('a new colour dyes the cloth of what is coloured by it, and the eyes', () => {
    const red = wear({ ...hero, clothing: { hat: { quality: 'normal', color: '#000000' }, top: { quality: 'normal', color: '#111111' } } } as Model, {
      palette: { a: '#ff0000', e: '#00ff00' },
    })
    expect(red.clothing).toMatchObject({ hat: { color: '#ff0000' }, top: { color: '#111111' } })
    expect(red.face?.eyeColor).toBe('#00ff00')
  })

  it('anyone at random is whole: a ready-made body, or every slot, colour and feature chosen', () => {
    expect(anyone(OPTIONS, () => 0)).toEqual({ skin: 'player:boy' })
    const own = anyone(OPTIONS, () => 0.999)
    expect(own.skin).toBe('')
    expect(Object.keys(own.parts!).sort()).toEqual(['armL', 'armR', 'bag', 'facial', 'glasses', 'hat', 'head', 'neck', 'outer', 'shoeL', 'shoeR', 'top'])
    expect(Object.keys(own.palette!)).toHaveLength(8)
    expect(Object.keys(own.face!).sort()).toEqual(['blush', 'brows', 'eyeGap', 'eyeSize', 'lids', 'mouthWide'])
  })

  it('every choice of the content stands on a page', () => {
    const racks = PAGES.flatMap((p) => p.sections)
    const lost = OPTIONS.filter(
      (o) =>
        o.kind !== 'look' &&
        !racks.some(
          (s) =>
            (o.kind === 'color' && s.color === o.channel) ||
            s.racks.some((r) => (o.kind === 'color' ? r.tint === o.channel : o.kind === 'face' ? r.group === o.group : r.slot === (o.slot ?? o.part))),
        ),
    )
    expect(lost.map((o) => o.id)).toEqual([])
  })
})
