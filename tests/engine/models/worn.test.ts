/** What skinned characters wear (`content/worn`), and where it sits on them (`attachment` of their models). */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DYE_CHANNELS, ModelDefSchema, WEAR, type WearSlot } from '../../../src/engine/models/defs'
import { buildSdfGeometry } from '../../../src/engine/models/sdfBody'
import { readSkin } from '../../../tools/models/skin_glb.mjs'
import { repoPath } from '../../helpers/content'
import { modelsOf, PACKS } from '../../helpers/models'

const cast = PACKS.flatMap(modelsOf).filter((m) => m.skinned)
const slots = Object.keys(WEAR) as WearSlot[]
/** What there is to wear, by its slot. */
const WORN: Record<Exclude<WearSlot, 'wrap'>, string[]> = {
  hat: [
    'worn:knit_cap',
    'worn:captain_cap',
    'worn:chef_hat',
    'worn:headband',
    'worn:beret',
    'worn:straw_hat',
    'worn:wreath',
    'worn:headphones',
    'worn:ears_headband',
  ],
  glasses: ['worn:round_glasses', 'worn:loupe', 'worn:star_glasses', 'worn:dark_glasses'],
  neck: ['worn:bow', 'worn:kerchief'],
  bag: ['worn:backpack', 'worn:satchel'],
  ears: ['worn:hair_flower', 'worn:earrings'],
  back: ['worn:cape'],
}

/** Where nothing can be put on, and why. */
type Bare = Partial<Record<WearSlot, string>>
const HEROES: Record<string, Bare> = {
  'player:boy': {},
  'player:maggie': { hat: 'her band and the bun over it' },
  'player:sailor': { hat: 'his cap' },
  'player:professor': { glasses: 'his own' },
  'player:curly': { wrap: 'her scarf', neck: 'her scarf' },
}
/** The animals one can be. */
const ANIMALS: Record<string, Bare> = {
  'villagers:bublik': { glasses: 'his own' },
  'villagers:gvozdik': {},
  // (her scarf has a fit marked `own`)
  'villagers:iriska': { hat: 'her cap', neck: 'her scarf', bag: 'her satchel' },
  'villagers:khlyastik': { hat: 'his cap', neck: 'his kerchief' },
  'villagers:klever': { hat: 'antlers come through it' },
  'villagers:klyaksa': { hat: 'her beret', ears: 'a duck has none' },
  'villagers:kolyuchka': { hat: 'her chef hat', neck: 'the knot would lie on the quills', bag: 'quills', back: 'quills' },
  'villagers:kuvshinka': { hat: 'the eyes stand on top of the head', glasses: 'the eyes stand on top of the head', ears: 'a frog has none' },
  'villagers:ponchik': { hat: 'his cap' },
  'villagers:pugovka': {},
  'villagers:ryabinka': { bag: 'her backpack', back: 'her backpack' },
  'villagers:zefirka': {},
  'workshops:iya': { hat: 'the strap of the goggles', glasses: 'the goggles', neck: 'her kerchief', back: 'the tail comes through it' },
  'workshops:runa': {},
  'workshops:lukyan': {},
  'events:pip': { hat: 'her cap', ears: 'a penguin has none' },
  'events:bruno': { bag: 'his backpack', back: 'his backpack' },
}

/** Whose scarf something of their own covers from behind. */
const OVER_THE_SCARF: Record<string, string> = {
  'events:bruno': 'his backpack',
  'events:myata': 'her wool',
  'player:sailor': 'his collar',
  'villagers:ryabinka': 'her backpack',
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

  it.each(modelsOf('worn').map((m) => [m.id, m] as const))('is smooth, and light enough for one of a crowd: %s', (_, { sdf, palette }) => {
    const triangles = buildSdfGeometry(sdf!, palette, [0, 0, 0]).index.length / 3
    expect(triangles).toBeGreaterThan(1200)
    // (what a crowd of them may cost: the cape, the biggest of them, and the straw hat are close to it)
    expect(triangles).toBeLessThan(5000)
  })

  // (the chest is 2 voxels before the middle, `content/worn`: what reaches farther stands in the air before it)
  it.each([...WORN.bag, ...WORN.back])('lies on the chest: %s', (id) => {
    const { sdf, palette } = modelsOf('worn').find((m) => m.id === id)!
    expect(buildSdfGeometry(sdf!, palette, [0, 0, 0]).max[2]).toBeLessThan(2.4)
  })

  it('fits all one can be, but where a thing of their own is in the file or their shape is not made for it', () => {
    expect(
      cast
        .filter((m) => /^(player|villagers):/.test(m.id))
        .map((m) => m.id)
        .sort(),
    ).toEqual(
      Object.keys({ ...HEROES, ...ANIMALS })
        .filter((id) => /^(player|villagers):/.test(id))
        .sort(),
    )
    for (const [id, bare] of Object.entries({ ...HEROES, ...ANIMALS })) {
      const { attachment } = cast.find((m) => m.id === id)!.skinned!
      expect(attachment?.map((a) => a.slot).sort(), id).toEqual(slots.filter((s) => !bare[s]).sort())
    }
  })

  it('goes round the neck from behind too: a scarf is not inside the head and the collar there', () => {
    const scarf = modelsOf('wardrobe').find((m) => m.id === 'wardrobe:neck_scarf_cozy')!.sdf!.shapes[0] as { r: [number, number, number] }
    for (const { id, skinned } of cast) {
      const fit = skinned!.attachment?.find((a) => a.slot === 'wrap')
      if (!fit) continue
      const { position } = readSkin(readFileSync(repoPath(`content/${id.replace(':', '/models/')}.glb`))) as { position: Float32Array }
      const tilt = ((fit.turn?.[0] ?? 0) * Math.PI) / 180
      let least = Infinity
      // (from one shoulder blade to the other)
      for (let deg = 140; deg <= 220; deg += 10) {
        const [side, back] = [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180)]
        const [x, z] = [side * scarf.r[0] * fit.scale[0], back * scarf.r[2] * fit.scale[2]]
        const [rim, y] = [Math.hypot(x, z), fit.at[1] - z * Math.sin(tilt)]
        // how far the body goes that way at the height of the scarf
        let body = 0
        for (let i = 0; i < position.length; i += 3) {
          const [dx, dz] = [position[i]! - fit.at[0], position[i + 2]! - fit.at[2]]
          if (Math.abs(position[i + 1]! - y) > 0.02 || Math.abs(dx * z - dz * x) > 0.02 * rim) continue
          body = Math.max(body, (dx * x + dz * z) / rim)
        }
        least = Math.min(least, rim - body)
      }
      if (OVER_THE_SCARF[id]) expect(least, id).toBeLessThan(0)
      else expect(least, id).toBeGreaterThan(-0.01)
    }
  })

  it('has one place for a slot', () => {
    const fit = { slot: 'hat', bone: 'spine005', at: [0, 1, 0], scale: [1, 1, 1] }
    const def = (attachment: unknown) => ModelDefSchema.safeParse({ id: 'a:b', palette: {}, skinned: { attachment } }).success
    expect(def([fit, { ...fit, slot: 'neck' }])).toBe(true)
    expect(def([fit, fit])).toBe(false)
    expect(def([{ ...fit, slot: 'shoes' }])).toBe(false)
  })
})
