import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import {
  TreasureLocationSchema,
  discoverTreasure,
  freshTreasureState,
  isTreasureDiscovered,
  loadTreasureState,
  resolveLocationCoords,
  undiscoveredLocations,
  type TreasureLocationDef,
  type TreasureState,
} from '../src/plugins/treasure/state'

const loadPackLocations = (): TreasureLocationDef[] => {
  const raw = JSON5.parse(readFileSync('content/treasure/treasure.locations.json5', 'utf8')) as {
    'treasure:locations': unknown[]
  }
  return raw['treasure:locations'].map((entry) => TreasureLocationSchema.parse(entry))
}

describe('buried treasure locations (HEY-56)', () => {
  it('validates the treasure locations content pack with unique stable IDs', () => {
    const defs = loadPackLocations()
    expect(defs.length).toBeGreaterThanOrEqual(5)
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length)
  })

  it('persists discovery across hole refill, revisit, and reload on the same island', () => {
    const defs = loadPackLocations()
    const target = defs[0]!
    const coords = resolveLocationCoords(target, 64, 64)

    // Simulate island A with independent hole tracking and treasure discovery state.
    const holes = new Map<string, { y: number; block: string }>()
    let islandA: TreasureState = freshTreasureState()

    // Dig the tile and discover the treasure.
    holes.set(`${coords.x},${coords.z}`, { y: 4, block: 'core:grass' })
    const first = discoverTreasure(islandA, target, coords, 3)
    expect(first.discovered).toBe(true)
    expect(isTreasureDiscovered(islandA, target.id)).toBe(true)

    // Refill the hole (hole presence is gone) and revisit the tile.
    holes.delete(`${coords.x},${coords.z}`)
    expect(holes.has(`${coords.x},${coords.z}`)).toBe(false)
    expect(isTreasureDiscovered(islandA, target.id)).toBe(true)

    // Save and reload Island A: discovery persists and cannot be re-discovered.
    const savedA = JSON.parse(JSON.stringify(islandA))
    islandA = loadTreasureState(savedA)
    expect(isTreasureDiscovered(islandA, target.id)).toBe(true)
    expect(discoverTreasure(islandA, target, coords, 4)).toEqual({ discovered: false, alreadyFound: true })
    expect(undiscoveredLocations(islandA, defs).map((d) => d.id)).not.toContain(target.id)
  })

  it('keeps discoveries isolated per island even at identical coordinates', () => {
    const defs = loadPackLocations()
    const target = defs[0]!
    const coordsA = resolveLocationCoords(target, 64, 64)
    const coordsB = resolveLocationCoords(target, 64, 64)
    expect(coordsA).toEqual(coordsB)

    // Two independent island save slots.
    const islandSaves = new Map<string, unknown>()

    // 1. Play Island A: discover target and save Island A.
    let active = loadTreasureState(islandSaves.get('island-a'))
    expect(discoverTreasure(active, target, coordsA, 2).discovered).toBe(true)
    islandSaves.set('island-a', JSON.parse(JSON.stringify(active)))

    // 2. Switch to Island B (same coordinates): Island A's discovery does NOT appear here.
    active = loadTreasureState(islandSaves.get('island-b'))
    expect(isTreasureDiscovered(active, target.id)).toBe(false)
    expect(undiscoveredLocations(active, defs).map((d) => d.id)).toContain(target.id)

    // 3. Switch back to Island A: discovery remains intact.
    active = loadTreasureState(islandSaves.get('island-a'))
    expect(isTreasureDiscovered(active, target.id)).toBe(true)
    expect(active.discovered[target.id]?.x).toBe(coordsA.x)
    expect(active.discovered[target.id]?.z).toBe(coordsA.z)
  })

  it('loads legacy saves with no treasure data without synthesizing a claim', () => {
    const defs = loadPackLocations()
    const fromUndefined = loadTreasureState(undefined)
    const fromEmpty = loadTreasureState({})
    expect(fromUndefined).toEqual(freshTreasureState())
    expect(fromEmpty).toEqual(freshTreasureState())
    expect(undiscoveredLocations(fromUndefined, defs)).toHaveLength(defs.length)
  })
})
