/** What a villager wears for an outfit: parts, colours, prop and the skinned model. */
import { describe, expect, it } from 'vitest'
import { dressOf, modelIn, shadowOf } from '../../../src/plugins/villagers/dress'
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
  })

  it('in their own outfit: their colours and their own prop win', () => {
    const own = dressOf(fox, outfitOf)
    expect(own.parts).toMatchObject({ head: 'heads:fox', tail: 'anatomy:fox_tail', top: 'wardrobe:top_shirt', outer: 'none', hat: 'none' })
    expect(own.palette).toEqual({ s: '#c96a3a', t: '#4477aa' })
    expect(own.prop).toBe('core:letter')
    // naming their own outfit is the same as naming none, and so is one the game no longer has
    expect(dressOf(fox, outfitOf, 'villagers:outfit_own')).toEqual(own)
    expect(dressOf(fox, outfitOf, 'villagers:outfit_gone')).toEqual(own)
  })

  it('in another outfit: its clothes, colours and prop, but the fur stays theirs', () => {
    const rain = dressOf(fox, outfitOf, 'villagers:outfit_rain')
    expect(rain.parts).toMatchObject({ head: 'heads:fox', outer: 'wardrobe:coat', tail: 'none', top: 'wardrobe:top_knit' })
    expect(rain.palette).toEqual({ s: '#c96a3a', t: '#333333' })
    expect(rain.prop).toBe('core:umbrella')
  })

  describe('with a model of their own', () => {
    const scarf: OutfitDef = { id: 'villagers:outfit_scarf', name: 'scarf', parts: { wrap: 'wardrobe:scarf' }, colors: { k: '#b63750' } }
    const all = (id: string) => (id === scarf.id ? scarf : outfits[id])
    const hare = villager('hare', { outfit: 'villagers:outfit_own', skin: 'villagers:hare', colors: { s: '#f2efe9', t: '#7a3a62' } })

    it('is dyed by their colours alone, holds what their outfit gives them, and has no part of a rig', () => {
      expect(dressOf(hare, all)).toEqual({ parts: {}, wear: undefined, palette: hare.colors, prop: 'core:book', skin: 'villagers:hare' })
    })

    it('a scarf goes over it; one they have on already is dyed instead', () => {
      expect(dressOf(hare, all, scarf.id)).toMatchObject({
        parts: {},
        wear: { wrap: 'wardrobe:scarf' },
        palette: { ...hare.colors, k: '#b63750' },
        // (what they carry in their own outfit stays in the hand)
        prop: 'core:book',
        skin: 'villagers:hare',
      })
      expect(dressOf({ ...hare, scarf: 't' }, all, scarf.id)).toMatchObject({ parts: {}, palette: { s: '#f2efe9', t: '#b63750' }, skin: 'villagers:hare' })
    })

    it('has their own thing on in any outfit; what is round the neck is put aside for a scarf', () => {
      const cook = { ...hare, wear: { hat: 'worn:chef_hat', neck: 'worn:bow' }, colors: { ...hare.colors, N: '#e58ba0' } }
      expect(dressOf(cook, all)).toMatchObject({ wear: cook.wear, palette: cook.colors })
      expect(modelIn(cook, dressOf(cook, all)).wear).toEqual(cook.wear)
      expect(dressOf(cook, all, 'villagers:outfit_gone').wear).toEqual(cook.wear)
      expect(dressOf(cook, all, scarf.id).wear).toEqual({ hat: 'worn:chef_hat', wrap: 'wardrobe:scarf' })
      // (one whose scarf is in the model has nothing else there)
      expect(dressOf({ ...cook, wear: { glasses: 'worn:loupe' }, scarf: 't' }, all, scarf.id).wear).toEqual({ glasses: 'worn:loupe' })
    })

    it('another outfit is a model of theirs, or nothing to them: nobody is put together of parts again', () => {
      const rain = { ...hare, skins: { 'villagers:outfit_rain': 'villagers:hare_rain' } }
      expect(dressOf(rain, all, 'villagers:outfit_rain')).toMatchObject({ skin: 'villagers:hare_rain', prop: 'core:umbrella' })
      expect(dressOf(hare, all, 'villagers:outfit_rain')).toEqual(dressOf(hare, all))
      expect(dressOf(hare, all, 'villagers:outfit_gone')).toEqual(dressOf(hare, all))
    })

    it('is drawn as tall as they are, with a face and a shadow of their own', () => {
      const small = { ...hare, scale: 0.9, face: { lashes: 3 } }
      const model = modelIn(small, dressOf(small, all))
      expect(model.scale * 12).toBeCloseTo(0.9)
      expect(model.face).toEqual({ lashes: 3 })
      expect(shadowOf(small).radius).toBeLessThan(shadowOf(hare).radius)
    })
  })

  it('does without an outfit', () => {
    const plain = dressOf(villager('mouse'), outfitOf)
    expect(plain.parts.top).toBe('wardrobe:top_knit')
    expect(plain.prop).toBeUndefined()
    expect(plain.skin).toBeUndefined()
  })
})
