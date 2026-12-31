/** What skinned characters wear (`content/worn`), and where it sits on them (`attachment` of their models). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DYE_CHANNELS, ModelDefSchema, WEAR, type WearSlot } from '../../../src/engine/models/defs'
import { repoPath } from '../../helpers/content'
import { modelsOf, PACKS } from '../../helpers/models'

const cast = PACKS.flatMap(modelsOf).filter((m) => m.skinned)
const slots = Object.keys(WEAR) as WearSlot[]
/** What there is to wear, by its slot. */
const WORN: Record<Exclude<WearSlot, 'wrap'>, string[]> = {
  hat: ['worn:knit_cap', 'worn:captain_cap', 'worn:chef_hat', 'worn:headband', 'worn:beret'],
  glasses: ['worn:round_glasses', 'worn:loupe'],
  neck: ['worn:bow', 'worn:kerchief'],
  bag: ['worn:backpack', 'worn:satchel'],
}

describe('what one wears', () => {
  it('has a colour of its own for every slot, which dyes nothing of the body', () => {
    const keys = slots.map((s) => WEAR[s].key)
    expect(new Set(keys).size).toBe(slots.length)
    for (const key of keys) expect(DYE_CHANNELS as readonly string[]).not.toContain(key)
  })

  it('is coloured by the letter of its slot; the rest of it is of no letter a palette has', () => {
    const models = new Map(modelsOf('worn').map((m) => [m.id, m]))
    expect([...models.keys()].sort()).toEqual(Object.values(WORN).flat().sort())
    for (const [slot, ids] of Object.entries(WORN))
      for (const id of ids) {
        const keys = Object.keys(models.get(id)!.palette)
        expect(keys, id).toContain(WEAR[slot as WearSlot].key)
        for (const key of keys.filter((k) => k !== WEAR[slot as WearSlot].key)) expect(key, id).toMatch(/^\d$/)
      }
  })

  it('sits on a bone both files of a character have', () => {
    for (const { id, skinned } of cast)
      for (const key of [id, ...(skinned!.light ? [skinned!.light] : [])]) {
        if (!skinned!.attachment) continue
        const file = readFileSync(repoPath('content/' + key.replace(':', '/models/') + '.glb'))
        const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { skins: { joints: number[] }[]; nodes: { name: string }[] }
        const bones = json.skins[0]!.joints.map((i) => json.nodes[i]!.name.replaceAll('.', ''))
        for (const fit of skinned!.attachment) expect(bones, `${key}: ${fit.slot}`).toContain(fit.bone)
      }
  })

  it('fits the five heroes, but where a thing of their own is in the file', () => {
    const own: Record<string, WearSlot[]> = {
      'player:boy': [],
      // (her band and the bun over it)
      'player:maggie': ['hat'],
      'player:sailor': ['hat'],
      'player:professor': ['glasses'],
      'player:curly': ['wrap', 'neck'],
    }
    const heroes = cast.filter((m) => m.id.startsWith('player:'))
    expect(heroes.map((m) => m.id)).toEqual(Object.keys(own))
    for (const { id, skinned } of heroes) expect(skinned!.attachment?.map((a) => a.slot).sort(), id).toEqual(slots.filter((s) => !own[id]!.includes(s)).sort())
  })

  it('has one place for a slot', () => {
    const fit = { slot: 'hat', bone: 'spine005', at: [0, 1, 0], scale: [1, 1, 1] }
    const def = (attachment: unknown) => ModelDefSchema.safeParse({ id: 'a:b', palette: {}, skinned: { attachment } }).success
    expect(def([fit, { ...fit, slot: 'neck' }])).toBe(true)
    expect(def([fit, fit])).toBe(false)
    expect(def([{ ...fit, slot: 'shoes' }])).toBe(false)
  })
})
