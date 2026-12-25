import { describe, expect, it } from 'vitest'
import { isAvailable } from '../../../src/plugins/collection/availability'
import { parseHall } from '../../../src/plugins/museum/layout'
import { InsectSchema } from '../../../src/engine/models/insect'
import { repoJson5 } from '../../helpers/content'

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
  flap?: 'flutter' | 'buzz'
  gait?: string
}

interface RawModel {
  id: string
  scale?: number
  palette?: Record<string, string>
  layers?: string[][]
  insect?: unknown
  winged?: boolean
}

interface RawRig {
  id: string
  parts?: Array<{ name?: string; model?: string; hidden?: boolean }>
}

const loadEntries = <T>(path: string): T[] => {
  const parsed = repoJson5<T[] | { entries: T[] }>(path)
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

  it('draws every stage 32 fish in one piece, each with its own outline', () => {
    const added = fish.slice(fish.findIndex((s) => s.id === 'collection:bleak'))
    expect(added).toHaveLength(24)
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
    expect(outlines.size).toBe(added.length)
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
  // tests/plugins/fishing/fishing-plugin.test.ts (the fish that bit is the one caught), tests/plugins/museum/museum-plugin.test.ts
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

  // The insect benchmark (docs/audits/11-wildlife-vertical-slice.md, section 3): what a generated model must keep.
  const drawn = (b: RawSpecies) => InsectSchema.parse(modelMap.get(b.model ?? b.id)!.insect)
  const PAIRS: Record<string, number> = { garden_spider: 4, pill_bug: 7, caterpillar: 6, snail: 0 }
  /** Spiders have none, a dragonfly's are two bristles between its eyes. */
  const NO_FEELERS = new Set(['garden_spider', 'dragonfly', 'red_dragonfly', 'damselfly'].map((id) => `collection:${id}`))

  it('draws every insect smooth: as many legs as it has in life, eyes with a glint, a look of its own', () => {
    const seen = new Map<string, string>()
    for (const b of bugs) {
      const model = modelMap.get(b.model ?? b.id)!
      const insect = drawn(b)
      expect(model.scale, b.id).toBeCloseTo(1 / 48)
      expect(insect.legs.length, `${b.id}: pairs of legs`).toBe(PAIRS[b.id.split(':')[1]!] ?? 3)
      expect(insect.feelers.length > 0, `${b.id}: feelers`).toBe(!NO_FEELERS.has(b.id))
      expect(insect.hulls.filter((h) => h.spots?.some((d) => d.key === 'i')).length, `${b.id}: a glint in each eye`).toBeGreaterThan(0)
      expect(Object.keys(model.palette ?? {}).length, `${b.id} palette`).toBeGreaterThanOrEqual(4)
      // two species may share a builder, never the shape and the colours both
      const look = JSON.stringify([insect, model.palette])
      expect(seen.get(look), `${b.id} looks like another`).toBeUndefined()
      seen.set(look, b.id)
    }
  })

  it('stands every insect on its feet: hips sunk in the body, toes on the ground', () => {
    for (const b of bugs)
      for (const l of drawn(b).legs) {
        if (l.use === 'hold') continue
        const toe = l.points.at(-1)!
        expect(toe[1], `${b.id}: a toe on the ground`).toBeLessThan(0.7)
        expect(Math.abs(toe[2]), `${b.id}: feet out to the sides`).toBeGreaterThan(Math.abs(l.points[0]![2]))
      }
  })

  it('gives wings that flap to the fliers and a gait to every body plan', () => {
    const gaits = new Set(['butterfly', 'moth', 'bee', 'dragonfly', 'beetle', 'scurry', 'hopper', 'skater', 'creeper'])
    const shown = (b: RawSpecies) => rigMap.get(b.model ?? b.id)!.parts!.find((p) => p.name === 'wingR')
    const winged = bugs.filter((b) => shown(b) && !shown(b)!.hidden)
    expect(winged.length).toBe(25)
    // …and beetles have theirs under the wing cases
    for (const id of ['ladybug', 'stag_beetle', 'rhino_beetle', 'cockchafer', 'rose_chafer', 'firefly', 'mantis'])
      expect(shown(bugs.find((b) => b.id === `collection:${id}`)!)?.hidden, id).toBe(true)
    for (const b of winged) {
      const names = rigMap.get(b.model ?? b.id)!.parts!.map((p) => p.name)
      expect(names, b.id).toEqual(expect.arrayContaining(['body', 'wingL', 'wingR']))
      // wings are painted in UPPERCASE
      const wing = modelMap
        .get(`${b.model ?? b.id}_wing_l`)!
        .layers!.flat()
        .join('')
      expect(wing, b.id).not.toMatch(/[a-z]/)
      // a wing is one voxel thick, with an edge and veins of its own shades
      const wingModel = modelMap.get(`${b.model ?? b.id}_wing_l`)!
      expect(wingModel.layers!.length, b.id).toBe(1)
      // …and is drawn as a sheet, the insect standing still (the museum, the pocket) too
      expect((wingModel as { wing?: unknown }).wing, b.id).toBeDefined()
      expect(modelMap.get(b.model ?? b.id)!.winged, b.id).toBe(true)
      expect(new Set(wing.replaceAll('.', '')).size, b.id).toBeGreaterThanOrEqual(3)
    }
    for (const b of bugs) if (b.gait) expect(gaits.has(b.gait), `${b.id}: ${b.gait}`).toBe(true)
    // nothing that buzzes moves like a butterfly, nothing that hops or skates is left to crawl
    const gaitOf = (id: string) => bugs.find((b) => b.id === `collection:${id}`)!.gait
    expect(['grasshopper', 'cricket', 'locust', 'springtail'].map(gaitOf)).toEqual(Array(4).fill('hopper'))
    expect(['dragonfly', 'red_dragonfly', 'damselfly'].map(gaitOf)).toEqual(Array(3).fill('dragonfly'))
    expect(gaitOf('pond_skater')).toBe('skater')
    expect(gaitOf('snail')).toBe('creeper')
    // …and wings folded on a trunk do not open and shut as a butterfly's do
    for (const b of winged) if (b.place?.includes('trees')) expect(b.flap, b.id).toBe('buzz')
  })
})
