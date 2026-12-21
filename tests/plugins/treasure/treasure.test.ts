import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { describe, expect, it } from 'vitest'
import {
  TreasureLocationSchema,
  freshTreasureState,
  loadTreasureState,
  undiscoveredLocations,
  type TreasureLocationDef,
} from '../../../src/plugins/treasure/state'

const loadPackLocations = (): TreasureLocationDef[] => {
  const raw = JSON5.parse(readFileSync('content/treasure/treasure.locations.json5', 'utf8')) as {
    entries: unknown[]
  }
  return raw.entries.map((entry) => TreasureLocationSchema.parse(entry))
}

describe('buried treasure locations (HEY-56)', () => {
  it('validates the treasure locations content pack with unique stable IDs', () => {
    const defs = loadPackLocations()
    expect(defs.length).toBeGreaterThanOrEqual(5)
    expect(new Set(defs.map((d) => d.id)).size).toBe(defs.length)
  })

  // what was found stays found, and stays on its own island: the plugin itself, in tests/integration/finds-plugins.test.ts

  it('loads legacy saves with no treasure data without synthesizing a claim', () => {
    const defs = loadPackLocations()
    const fromUndefined = loadTreasureState(undefined)
    const fromEmpty = loadTreasureState({})
    expect(fromUndefined).toEqual(freshTreasureState())
    expect(fromEmpty).toEqual(freshTreasureState())
    expect(undiscoveredLocations(fromUndefined, defs)).toHaveLength(defs.length)
  })
})
