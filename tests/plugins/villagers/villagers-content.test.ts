/** Who can live on the island: every neighbour's model, parts, home and tastes are really there. */
import { ModelDefSchema } from '../../../src/engine/models/defs'
import { existsSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { repoPath } from '../../helpers/content'

const files = import.meta.glob<string>('../../../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
const all = <T>(name: string): T[] =>
  Object.entries(files)
    .filter(([p]) => p.endsWith(`/${name}.json5`))
    .flatMap(([, text]) => {
      const d = JSON5.parse(text) as T[] | { entries?: T[] }
      return Array.isArray(d) ? d : (d.entries ?? [])
    })
const ids = (name: string) => new Set(all<{ id: string }>(name).map((d) => d.id))

interface Villager {
  id: string
  name: string
  skin?: string
  scarf?: string
  head: string
  outfit: string
  anatomy?: Record<string, string>
  personality: string
}

const villagers = all<Villager>('villagers.villagers')
/** Those drawn as one skinned model (the rest are put together of parts). */
const skinnedOnes = villagers.filter((v) => v.skin)
const models = new Map(
  all<{ id: string; skinned?: { light?: string; clipsFrom?: string; walks?: string; clips?: Record<string, string> } }>('models').map((m) => [m.id, m]),
)

describe('neighbours', () => {
  it('have names of their own', () => {
    expect(villagers.length).toBeGreaterThan(0)
    expect(skinnedOnes.length).toBeGreaterThan(0)
    expect(new Set(villagers.map((v) => v.id)).size).toBe(villagers.length)
    expect(new Set(villagers.map((v) => v.name)).size).toBe(villagers.length)
  })

  it('have a skinned model with its light copy, if they have one', () => {
    const glb = (id: string) => {
      const [pack, name] = id.split(':')
      return repoPath(`content/${pack}/models/${name}.glb`)
    }
    for (const v of skinnedOnes) {
      const skinned = models.get(v.skin!)?.skinned
      expect(skinned, v.id).toBeDefined()
      for (const id of [v.skin!, skinned!.light!, skinned!.clipsFrom!]) expect(existsSync(glb(id)), `${v.id}: ${id}`).toBe(true)
    }
  })

  it('walk a walk that is really in the files they take clips from', () => {
    /** Names of the animations in a glb (its JSON is the first chunk). */
    const clipsOf = (id: string): string[] => {
      const [pack, name] = id.split(':')
      const file = readFileSync(repoPath(`content/${pack}/models/${name}.glb`))
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { animations?: { name: string }[] }
      return (json.animations ?? []).map((a) => a.name)
    }
    let checked = 0
    for (const [id, { skinned }] of models) {
      if (!skinned?.clipsFrom || !skinned.clips) continue
      checked++
      const walks = models.get(skinned.clipsFrom)?.skinned?.walks
      const there = [...clipsOf(skinned.clipsFrom), ...(walks ? clipsOf(walks) : [])]
      for (const clip of Object.values(skinned.clips)) expect(there, id).toContain(clip)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('have parts, an outfit, a character and a home', () => {
    const outfits = ids('villagers.outfits')
    const people = ids('villagers.personalities')
    const homes = ids('villagers.homes')
    for (const v of villagers) {
      for (const part of [v.head, ...Object.values(v.anatomy ?? {})]) expect(models.has(part), `${v.id}: ${part}`).toBe(true)
      expect(outfits.has(v.outfit), `${v.id}: ${v.outfit}`).toBe(true)
      expect(people.has(v.personality), v.id).toBe(true)
      expect(homes.has(v.personality), v.id).toBe(true)
    }
  })
})

it('fits daily wraps to a bone present in both versions of every skinned neighbour, or to the scarf they have on', () => {
  const wardrobe = all<{ id: string; wardrobe: string[] }>('villagers.personalities')
  const outfits = all<{ id: string; parts: Record<string, string> }>('villagers.outfits')
  for (const v of skinnedOnes) {
    const skin = ModelDefSchema.parse(models.get(v.skin!)).skinned!
    if (v.scarf)
      expect(
        skin.surfaces!.map((s) => s.dye),
        v.id,
      ).toContain(v.scarf)
    const socket = skin.attachment
    // (a scarf can be put on nobody whose model has no place for one)
    if (!socket) continue
    expect(socket.slot).toBe('wrap')
    expect(!!v.scarf, v.id).toBe(!!socket.own)
    const options = wardrobe.find((p) => p.id === v.personality)!.wardrobe
    const wraps = outfits.filter((o) => options.includes(o.id) && o.parts.wrap)
    expect(wraps.length, v.id).toBeGreaterThanOrEqual(2)
    for (const wrap of wraps) expect(models.has(wrap.parts.wrap!)).toBe(true)
    for (const key of [v.skin!, skin.light!]) {
      const file = readFileSync(repoPath('content/' + key.replace(':', '/models/') + '.glb'))
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString())
      const bones = json.skins[0].joints.map((i: number) => json.nodes[i].name.replaceAll('.', ''))
      expect(bones, key).toContain(socket.bone)
    }
  }
})
