/** What a villager wears for an outfit: parts, colours, prop and the skinned model. */
import { describe, expect, it } from 'vitest'
import { dressOf } from '../../../src/plugins/villagers/dress'
import type { OutfitDef, VillagerDef } from '../../../src/plugins/villagers'

const villager = (id: string, more: Partial<VillagerDef> = {}): VillagerDef => ({
  id: `villagers:${id}`,
  name: id,
  she: false,
  animal: 'fox',
  head: `heads:${id}`,
  personality: 'villagers:calm',
  phrase: '',
  colors: {},
  house: {},
  ...more,
})

describe('what a villager wears', () => {
  const outfits: Record<string, OutfitDef> = {
    'villagers:outfit_own': {
      id: 'villagers:outfit_own',
      name: 'own',
      parts: { top: 'wardrobe:top_shirt' },
      colors: { s: '#000000', t: '#111111' },
      prop: 'core:book',
    },
    'villagers:outfit_rain': {
      id: 'villagers:outfit_rain',
      name: 'rain',
      parts: { outer: 'wardrobe:coat', tail: 'none' },
      colors: { s: '#222222', t: '#333333' },
      prop: 'core:umbrella',
    },
  }
  const outfitOf = (id: string) => outfits[id]
  const fox = villager('fox', {
    outfit: 'villagers:outfit_own',
    anatomy: { tail: 'anatomy:fox_tail' },
    colors: { s: '#c96a3a', t: '#4477aa' },
    prop: 'core:letter',
    skin: 'villagers:fox_skin',
    skins: { 'villagers:outfit_rain': 'villagers:fox_rain_skin' },
  })

  it('in their own outfit: their colours and their own prop win, the body is their skinned model', () => {
    const own = dressOf(fox, outfitOf)
    expect(own.parts).toMatchObject({ head: 'heads:fox', tail: 'anatomy:fox_tail', top: 'wardrobe:top_shirt', outer: 'none', hat: 'none' })
    expect(own.palette).toEqual({ s: '#c96a3a', t: '#4477aa' })
    expect(own.prop).toBe('core:letter')
    expect(own.skin).toBe('villagers:fox_skin')
    // naming their own outfit is the same as naming none
    expect(dressOf(fox, outfitOf, 'villagers:outfit_own')).toEqual(own)
  })

  it('a skinned body is dyed by their colours alone: those of an outfit are of clothes it does not wear, but for a scarf', () => {
    const all: Record<string, OutfitDef> = {
      'villagers:outfit_own': { id: 'villagers:outfit_own', name: 'own', parts: { top: 'wardrobe:top_shirt' }, colors: { t: '#111111', p: '#222222' } },
      'villagers:outfit_scarf': { id: 'villagers:outfit_scarf', name: 'scarf', parts: { wrap: 'wardrobe:scarf' }, colors: { k: '#b63750' } },
    }
    const hare = villager('hare', { outfit: 'villagers:outfit_own', skin: 'villagers:hare', colors: { s: '#f2efe9' } })
    expect(dressOf(hare, (id) => all[id]).palette).toEqual({ s: '#f2efe9' })
    const scarfed = dressOf(hare, (id) => all[id], 'villagers:outfit_scarf')
    expect(scarfed.palette).toEqual({ s: '#f2efe9', k: '#b63750' })
    expect(scarfed.wear).toEqual({ wrap: 'wardrobe:scarf' })
    expect(dressOf(hare, (id) => all[id]).wear).toBeUndefined()
    // (drawn from pieces, they wear the outfit)
    expect(dressOf({ ...hare, skin: undefined }, (id) => all[id]).palette).toEqual({ s: '#f2efe9', t: '#111111', p: '#222222' })
  })

  it('in another outfit: its clothes, colours and prop, but the fur stays theirs', () => {
    const rain = dressOf(fox, outfitOf, 'villagers:outfit_rain')
    expect(rain.parts).toMatchObject({ head: 'heads:fox', outer: 'wardrobe:coat', tail: 'none', top: 'wardrobe:top_knit' })
    expect(rain.palette).toEqual({ s: '#c96a3a', t: '#333333' })
    expect(rain.prop).toBe('core:umbrella')
    expect(rain.skin).toBe('villagers:fox_rain_skin')
  })

  it('a scarf round the neck leaves in the hand what they carry in their own outfit', () => {
    const wrapped: Record<string, OutfitDef> = {
      ...outfits,
      'villagers:outfit_wrap': { id: 'villagers:outfit_wrap', name: 'scarf', parts: { wrap: 'wardrobe:wrap' }, colors: { t: '#444444' } },
    }
    const of = (id: string) => wrapped[id]
    expect(dressOf({ ...fox, prop: undefined }, of, 'villagers:outfit_wrap')).toMatchObject({ prop: 'core:book', skin: 'villagers:fox_skin' })
    expect(dressOf(fox, of, 'villagers:outfit_wrap').prop).toBe('core:letter')
  })

  it('does without an outfit, and has no skinned model for an outfit nobody made one for', () => {
    const plain = dressOf(villager('mouse'), outfitOf)
    expect(plain.parts.top).toBe('wardrobe:top_knit')
    expect(plain.prop).toBeUndefined()
    expect(plain.skin).toBeUndefined()
    expect(dressOf(villager('owl', { skin: 'villagers:owl_skin' }), outfitOf, 'villagers:outfit_rain').skin).toBeUndefined()
  })
})
