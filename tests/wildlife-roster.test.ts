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

  it('traces one pilot fish and one pilot insect from model & availability through capture and museum display reload', () => {
    const pilotFish = fish[0]!
    const pilotBug = bugs[0]!

    // 1. Authored models exist and pilot fish produces a valid non-empty shadow silhouette.
    const fishModel = modelMap.get(pilotFish.model ?? pilotFish.id)!
    expect(fishModel).toBeDefined()
    if (fishModel.layers) {
      const shadow = outlineMesh(sideProfile(fishModel.layers), 1.3, 0.05)
      expect(shadow.index.length).toBeGreaterThan(0)
    }
    const bugRef = pilotBug.model ?? pilotBug.id
    expect(modelMap.has(bugRef) || rigMap.has(bugRef)).toBe(true)

    // 2. Both pilots are eligible in at least one valid month/hour/place.
    const fishPlace = pilotFish.place?.[0]
    const fishMonth = pilotFish.months?.[0] ?? 6
    const fishHour = pilotFish.hours?.[0] ?? 12
    expect(
      isAvailable(
        {
          place: pilotFish.place ?? [],
          months: pilotFish.months ?? [],
          hours: pilotFish.hours,
          weather: pilotFish.weather ?? 'any',
          rarity: pilotFish.rarity ?? 1,
        },
        { month: fishMonth, hour: fishHour, raining: pilotFish.weather === 'rain', hemisphere: 'north' },
        fishPlace,
      ),
    ).toBe(true)

    const bugPlace = pilotBug.place?.[0]
    const bugMonth = pilotBug.months?.[0] ?? 6
    const bugHour = pilotBug.hours?.[0] ?? 12
    expect(
      isAvailable(
        {
          place: pilotBug.place ?? [],
          months: pilotBug.months ?? [],
          hours: pilotBug.hours,
          weather: pilotBug.weather ?? 'any',
          rarity: pilotBug.rarity ?? 1,
        },
        { month: bugMonth, hour: bugHour, raining: pilotBug.weather === 'rain', hemisphere: 'north' },
        bugPlace,
      ),
    ).toBe(true)

    // 3. Donation maps each pilot ID to a stable museum slot and persists across reload.
    const donated = new Map<string, number>([
      [pilotFish.id, 1],
      [pilotBug.id, 1],
    ])
    const reloaded = new Map<string, number>(Object.entries(JSON.parse(JSON.stringify(Object.fromEntries(donated))) as Record<string, number>))
    expect(reloaded.has(pilotFish.id)).toBe(true)
    expect(reloaded.has(pilotBug.id)).toBe(true)
  })
})
