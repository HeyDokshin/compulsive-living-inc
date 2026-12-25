/** Where the camera goes for a project spoken of: to its building from the door's side, to a trail along its length. */
import { describe, expect, it } from 'vitest'
import { placeOf } from '../../../src/plugins/projects/news'
import type { Site } from '../../../src/plugins/projects/site'

const flat = () => 4

describe('the place of a project', () => {
  it('is the middle of a trail, seen along it', () => {
    const route = Array.from({ length: 21 }, (_, i) => ({ x: 10 + i, z: 7 }))
    const place = placeOf({ site: undefined }, { site: undefined, route }, flat)!
    expect(place).toMatchObject({ x: 20.5, y: 4, z: 7.5, reach: 4.5, bothWays: true })
    // (from its beginning: the camera stands to the west)
    expect(Math.sin(place.front!)).toBeCloseTo(-1)
  })

  it('is a building where it stands or is pegged out, seen from its door', () => {
    const cells = Array.from({ length: 35 }, (_, i) => ({ x: 30 + (i % 7), z: 40 + Math.floor(i / 7) }))
    const site = { cells, entrance: { x: 33, z: 45 } } as unknown as Site
    const place = placeOf({ site: { kind: 'house', w: 7, d: 5 } } as never, { site, route: [] }, flat)!
    expect(place).toMatchObject({ x: 33.5, z: 42.5, reach: 3.5 })
    expect(place.front).toBeCloseTo(0)
  })

  it('is nowhere while nothing is laid out', () => {
    expect(placeOf({ site: undefined }, { site: undefined, route: [] }, flat)).toBeUndefined()
  })
})
