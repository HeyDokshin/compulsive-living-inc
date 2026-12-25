/** The sky in a room's windows and the evening in the room follow the sun outside, whenever it sets. */
import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import rooms from '../../../src/plugins/rooms'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

interface Kit {
  build(spec: object): { setLights(on: boolean): void }
}

/** How much of the evening a room with a window has taken at an hour: 0 by day. */
function evening(hour: number, sun: Sun): number {
  const { g, systems } = sunlit(hour, sun)
  Object.assign(g.api, { interiors: { current: 'house:home', roomAt: () => null } })
  Object.assign(g.api.world as object, { pickThrough: () => () => {} })
  g.load(rooms as never)
  const s = { material: 'paint', color: '#ffffff' }
  const shell = (g.services['rooms:kit'] as Kit).build({
    box: { x0: 0, z0: 0, w: 8, d: 8 },
    floorY: 5,
    height: 3,
    doors: [{ x: 4, z: 7 }],
    windows: [{ x: 2, z: 0 }],
    look: { wall: s, wainscot: null, floor: s, trim: s, door: s, curtain: null, mat: s },
  })
  shell.setLights(true)
  systems.interiors!({ dt: 0.016 })
  const light = { sky: new Color('#ffffff'), ground: new Color('#ffffff'), ambient: 1, sunIntensity: 1 }
  g.hooks.run('light:adjust', light as never, undefined as never)
  return 1 - light.sky.b
}

describe('a room with windows', () => {
  it('has no evening at noon and has one at midnight', () => {
    expect(evening(12, EVEN)).toBe(0)
    expect(evening(0, EVEN)).toBeGreaterThan(0)
  })

  it('has none yet at 19:30 when the sun is up till 20', () => {
    expect(evening(19.5, ISLAND)).toBe(0)
  })

  it('has one at 17:30 after a sunset at 16', () => {
    expect(evening(17.5, WINTER)).toBeGreaterThan(0)
  })
})
