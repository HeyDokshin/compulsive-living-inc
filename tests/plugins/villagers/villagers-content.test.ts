/** Who can live on the island: every neighbour's model, home and tastes are really there. */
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
  skin: string
  scarf?: string
  prop?: string
  personality: string
}

const villagers = all<Villager>('villagers.villagers')
const models = new Map(
  all<{ id: string; skinned?: { light?: string; clipsFrom?: string; walks?: string; clips?: Record<string, string>; moves?: Record<string, unknown> } }>(
    'models',
  ).map((m) => [m.id, m]),
)

describe('neighbours', () => {
  it('have names of their own', () => {
    expect(villagers.length).toBeGreaterThan(0)
    expect(new Set(villagers.map((v) => v.id)).size).toBe(villagers.length)
    expect(new Set(villagers.map((v) => v.name)).size).toBe(villagers.length)
  })

  it('have a skinned model with its light copy', () => {
    const glb = (id: string) => {
      const [pack, name] = id.split(':')
      return repoPath(`content/${pack}/models/${name}.glb`)
    }
    for (const v of villagers) {
      const skinned = models.get(v.skin)?.skinned
      expect(skinned, v.id).toBeDefined()
      for (const id of [v.skin, skinned!.light!, skinned!.clipsFrom!]) expect(existsSync(glb(id)), `${v.id}: ${id}`).toBe(true)
    }
  })

  it('walk a walk, and clap a clap, that is really with whom they take clips from', () => {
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
      const lender = models.get(skinned.clipsFrom)?.skinned
      const walks = lender?.walks
      // (or a move the game makes itself: a clap further out)
      const there = [...clipsOf(skinned.clipsFrom), ...(walks ? clipsOf(walks) : []), ...Object.keys(lender?.moves ?? {})]
      for (const clip of Object.values(skinned.clips)) expect(there, id).toContain(clip)
    }
    expect(checked).toBeGreaterThan(0)
  })

  it('have a character and a home, and what they carry is there', () => {
    const items = new Set([...ids('items'), ...ids('villagers.items')])
    const people = ids('villagers.personalities')
    const homes = ids('villagers.homes')
    for (const v of villagers) {
      if (v.prop) expect(items.has(v.prop), `${v.id}: ${v.prop}`).toBe(true)
      expect(people.has(v.personality), v.id).toBe(true)
      expect(homes.has(v.personality), v.id).toBe(true)
    }
  })
})

it('fits daily wraps to a bone present in both versions of every skinned neighbour, or to the scarf they have on', () => {
  const wardrobe = all<{ id: string; wardrobe: string[] }>('villagers.personalities')
  const outfits = all<{ id: string; wrap?: string }>('villagers.outfits')
  for (const v of villagers) {
    const skin = ModelDefSchema.parse(models.get(v.skin)).skinned!
    if (v.scarf)
      expect(
        skin.surfaces!.map((s) => s.dye),
        v.id,
      ).toContain(v.scarf)
    const socket = skin.attachment?.find((a) => a.slot === 'wrap')
    if (!socket) expect.unreachable(`no place for a scarf: ${v.id}`)
    expect(!!v.scarf, v.id).toBe(!!socket.own)
    const options = wardrobe.find((p) => p.id === v.personality)!.wardrobe
    const wraps = outfits.filter((o) => options.includes(o.id) && o.wrap)
    expect(wraps.length, v.id).toBeGreaterThanOrEqual(2)
    for (const wrap of wraps) expect(models.has(wrap.wrap!)).toBe(true)
    for (const key of [v.skin, skin.light!]) {
      const file = readFileSync(repoPath('content/' + key.replace(':', '/models/') + '.glb'))
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString())
      const bones = json.skins[0].joints.map((i: number) => json.nodes[i].name.replaceAll('.', ''))
      expect(bones, key).toContain(socket.bone)
    }
  }
})
