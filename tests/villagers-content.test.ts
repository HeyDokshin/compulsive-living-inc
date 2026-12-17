/** Who can live on the island: every neighbour's model, parts, home and tastes are really there. */
import { existsSync, readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'

const files = import.meta.glob<string>('../content/**/*.json5', { query: '?raw', import: 'default', eager: true })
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
  head: string
  outfit: string
  anatomy?: Record<string, string>
  personality: string
}

const villagers = all<Villager>('villagers.villagers')
const models = new Map(
  all<{ id: string; skinned?: { light?: string; clipsFrom?: string; walks?: string; clips?: Record<string, string> } }>('models').map((m) => [m.id, m]),
)

describe('neighbours', () => {
  it('have names of their own', () => {
    expect(new Set(villagers.map((v) => v.id)).size).toBe(villagers.length)
    expect(new Set(villagers.map((v) => v.name)).size).toBe(villagers.length)
  })

  it('have a skinned model with its light copy, if they have one', () => {
    const glb = (id: string) => {
      const [pack, name] = id.split(':')
      return `content/${pack}/models/${name}.glb`
    }
    for (const v of villagers) {
      if (!v.skin) continue
      const skinned = models.get(v.skin)?.skinned
      expect(skinned, v.id).toBeDefined()
      for (const id of [v.skin, skinned!.light!, skinned!.clipsFrom!]) expect(existsSync(glb(id)), `${v.id}: ${id}`).toBe(true)
    }
  })

  it('walk a walk that is really in the files they take clips from', () => {
    /** Names of the animations in a glb (its JSON is the first chunk). */
    const clipsOf = (id: string): string[] => {
      const [pack, name] = id.split(':')
      const file = readFileSync(`content/${pack}/models/${name}.glb`)
      const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as { animations?: { name: string }[] }
      return (json.animations ?? []).map((a) => a.name)
    }
    for (const [id, { skinned }] of models) {
      if (!skinned?.clipsFrom || !skinned.clips) continue
      const walks = models.get(skinned.clipsFrom)?.skinned?.walks
      const there = [...clipsOf(skinned.clipsFrom), ...(walks ? clipsOf(walks) : [])]
      for (const clip of Object.values(skinned.clips)) expect(there, id).toContain(clip)
    }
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
