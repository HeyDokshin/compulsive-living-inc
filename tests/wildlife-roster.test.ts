import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import { isAvailable } from '../src/plugins/collection/availability'
import { outlineMesh, sideProfile } from '../src/plugins/fishing/outline'
import { parseHall } from '../src/plugins/museum/layout'

interface RawSpecies {
  id: string
  kind: 'fish' | 'bug' | 'fossil' | 'mineral'
  name: string
  model?: string
  place?: string[]
  months?: number[]
  hours?: [number, number]
  weather?: 'any' | 'rain' | 'dry'
  rarity?: number
  size?: number
}

interface RawModel {
  id: string
  layers?: string[][]
}

interface RawRig {
  id: string
  parts?: Array<{ model?: string }>
}

const loadEntries = <T>(path: string): T[] => {
  const parsed = JSON5.parse(readFileSync(path, 'utf8')) as T[] | { entries: T[] }
  return Array.isArray(parsed) ? parsed : parsed.entries
}

describe('fish and insect pilot and roster verification (HEY-49)', () => {
  const species = loadEntries<RawSpecies>('content/collection/collection.species.json5')
  const models = loadEntries<RawModel>('content/collection/models.json5')
  const rigs = loadEntries<RawRig>('content/collection/rigs.json5')
  const layouts = loadEntries<{ id: string; rows: string[] }>('content/museum/museum.layouts.json5')

  const modelMap = new Map(models.map((m) => [m.id, m]))
  const rigMap = new Map(rigs.map((r) => [r.id, r]))
  const fish = species.filter((s) => s.kind === 'fish')
  const bugs = species.filter((s) => s.kind === 'bug')

  it('has 52 fish and 50 insects with distinct stable IDs (stage 32 added 24 and 16)', () => {
    expect(fish.length).toBe(52)
    expect(bugs.length).toBe(50)
    expect(new Set(fish.map((f) => f.id)).size).toBe(fish.length)
    expect(new Set(bugs.map((b) => b.id)).size).toBe(bugs.length)
  })

  it('keeps every fish in the water all year, at any hour and in any weather: rarity alone decides', () => {
    const away = loadEntries<RawSpecies>('content/expeditions/collection.species.json5').filter((s) => s.kind === 'fish')
    for (const f of [...fish, ...away]) expect([f.months, f.hours, f.weather], f.id).toEqual([undefined, undefined, undefined])
  })

  it('ensures every fish and insect resolves to an authored model or rig', () => {
    for (const s of [...fish, ...bugs]) {
      const ref = s.model ?? s.id
      const hasModel = modelMap.has(ref)
      const hasRig = rigMap.has(ref)
      expect(hasModel || hasRig, `missing model/rig for ${s.id} (${ref})`).toBe(true)
      if (hasRig) {
        const rig = rigMap.get(ref)!
        for (const part of rig.parts ?? []) {
          if (part.model) expect(modelMap.has(part.model), `missing rig part model ${part.model} for ${s.id}`).toBe(true)
        }
      }
    }
  })

  it('draws every stage 32 species in one piece, each with its own outline', () => {
    const from = { fish: 'collection:bleak', bug: 'collection:red_admiral' }
    const added = [fish.slice(fish.findIndex((s) => s.id === from.fish)), bugs.slice(bugs.findIndex((s) => s.id === from.bug))].flat()
    expect(added).toHaveLength(40)
    const outlines = new Set<string>()
    for (const s of added) {
      const layers = modelMap.get(s.id)!.layers!
      const cells = new Set<string>()
      layers.forEach((rows, y) => rows.forEach((row, z) => [...row].forEach((c, x) => c !== '.' && cells.add(`${x},${y},${z}`))))
      outlines.add([...cells].join(' '))
      const open = [cells.values().next().value!]
      cells.delete(open[0]!)
      while (open.length) {
        const [x, y, z] = open.pop()!.split(',').map(Number) as [number, number, number]
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (let dz = -1; dz <= 1; dz++) {
              const next = `${x + dx},${y + dy},${z + dz}`
              if (cells.delete(next)) open.push(next)
            }
      }
      expect([...cells], `${s.id}: loose voxels`).toEqual([])
    }
    // butterflies of one build share an outline; nothing else does
    expect(outlines.size).toBeGreaterThanOrEqual(39)
  })

  it('verifies museum hall has adequate F and B display slots for the full fish and insect roster', () => {
    const mainHall = layouts.find((l) => l.id === 'museum:hall')!
    const parsed = parseHall(mainHall.rows)
    const fishSlots = parsed.slots.fish
    const bugSlots = parsed.slots.bug
    expect(fishSlots.length).toBeGreaterThanOrEqual(fish.length)
    expect(bugSlots.length).toBeGreaterThanOrEqual(bugs.length)
  })

  // A catch recorded, given to the museum and kept through a reload is played by the real plugins:
  // tests/fishing-plugin.test.ts (the fish that bit is the one caught), tests/museum-plugin.test.ts
  // (the journal through a save, gifts at the desk and their rewards through a reload).

  it('lets every fish and insect be met: in each of its places there is a month, an hour and a weather for it', () => {
    const hours = Array.from({ length: 48 }, (_, i) => i / 2)
    for (const s of [...fish, ...bugs]) {
      const habitat = { place: s.place ?? [], months: s.months ?? [], hours: s.hours, weather: s.weather ?? 'any', rarity: s.rarity ?? 1 }
      expect(habitat.place.length, s.id).toBeGreaterThan(0)
      for (const place of habitat.place) {
        const met = Array.from({ length: 12 }, (_, month) => month).some((month) =>
          hours.some((hour) => [false, true].some((raining) => isAvailable(habitat, { month, hour, raining, hemisphere: 'north' }, place))),
        )
        expect(met, `${s.id} in ${place}`).toBe(true)
      }
    }
  })

  it('gives every fish a shadow in the water of its own outline', () => {
    for (const f of fish) {
      const layers = modelMap.get(f.model ?? f.id)?.layers
      if (!layers) continue // a rig: drawn as it is
      expect(outlineMesh(sideProfile(layers), 1.3, 0.05).index.length, f.id).toBeGreaterThan(0)
    }
  })
})
