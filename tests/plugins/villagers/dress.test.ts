/** What a villager wears for an outfit: the model they are drawn by, its dyes, a scarf, the thing in their hand. */
import { describe, expect, it } from 'vitest'
import { dressOf, modelIn, shadowOf } from '../../../src/plugins/villagers/dress'
import type { OutfitDef, VillagerDef } from '../../../src/plugins/villagers'

const hare: VillagerDef = {
  id: 'villagers:hare',
  name: 'hare',
  she: false,
  animal: 'hare',
  skin: 'villagers:hare',
  prop: 'core:book',
  personality: 'villagers:calm',
  phrase: '',
  colors: { s: '#f2efe9', t: '#7a3a62' },
  house: {},
}

describe('what a villager wears', () => {
  const outfits: OutfitDef[] = [
    { id: 'villagers:outfit_scarf', name: 'scarf', wrap: 'wardrobe:scarf', colors: { k: '#b63750' } },
    { id: 'villagers:outfit_rain', name: 'rain', colors: { t: '#333333' }, prop: 'core:umbrella' },
  ]
  const outfitOf = (id: string) => outfits.find((o) => o.id === id)
  const own = dressOf(hare, outfitOf)

  it('is drawn by their model, dyed by their colours, with what they carry in the hand', () => {
    expect(own).toEqual({ skin: 'villagers:hare', palette: hare.colors, prop: 'core:book' })
    expect(modelIn(hare, own)).toMatchObject({ shape: 'skinned', ref: 'villagers:hare', palette: hare.colors, wear: undefined, scale: 1 })
  })

  it('a scarf goes over it; one they have on already is dyed instead', () => {
    expect(dressOf(hare, outfitOf, 'villagers:outfit_scarf')).toEqual({ ...own, wear: { wrap: 'wardrobe:scarf' }, palette: { ...hare.colors, k: '#b63750' } })
    expect(dressOf({ ...hare, scarf: 't' }, outfitOf, 'villagers:outfit_scarf')).toEqual({ ...own, palette: { s: '#f2efe9', t: '#b63750' } })
  })

  it('another outfit is a model of theirs, with a thing of its own to carry, or nothing to them', () => {
    const rain = { ...hare, skins: { 'villagers:outfit_rain': 'villagers:hare_rain' } }
    expect(dressOf(rain, outfitOf, 'villagers:outfit_rain')).toEqual({ ...own, skin: 'villagers:hare_rain', prop: 'core:umbrella' })
    expect(dressOf(hare, outfitOf, 'villagers:outfit_rain')).toEqual(own)
    // (and so is one the game no longer has)
    expect(dressOf(rain, outfitOf, 'villagers:outfit_gone')).toEqual(own)
  })

  it('has their own thing on in any outfit; what is round the neck is put aside for a scarf', () => {
    const cook = { ...hare, wear: { hat: 'worn:chef_hat', neck: 'worn:bow' }, colors: { ...hare.colors, N: '#e58ba0' } }
    expect(dressOf(cook, outfitOf)).toMatchObject({ wear: cook.wear, palette: cook.colors })
    expect(modelIn(cook, dressOf(cook, outfitOf)).wear).toEqual(cook.wear)
    expect(dressOf(cook, outfitOf, 'villagers:outfit_gone').wear).toEqual(cook.wear)
    expect(dressOf(cook, outfitOf, 'villagers:outfit_scarf').wear).toEqual({ hat: 'worn:chef_hat', wrap: 'wardrobe:scarf' })
    // (one whose scarf is in the model has nothing else there)
    expect(dressOf({ ...cook, wear: { glasses: 'worn:loupe' }, scarf: 't' }, outfitOf, 'villagers:outfit_scarf').wear).toEqual({ glasses: 'worn:loupe' })
  })

  it('is drawn as tall as they are, with a face and a shadow of their own', () => {
    const small = { ...hare, scale: 0.9, face: { lashes: 3 } }
    expect(modelIn(small, dressOf(small, outfitOf))).toMatchObject({ scale: 0.9, face: { lashes: 3 } })
    expect(shadowOf(small).radius).toBeLessThan(shadowOf(hare).radius)
  })
})
