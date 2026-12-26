/** Lamps and lanterns put out on the island come on with the sunset, whenever the weather says it is. */
import { describe, expect, it } from 'vitest'
import decor from '../../../src/plugins/decor'
import { EVEN, ISLAND, sunlit, WINTER, type Sun } from '../../helpers/sunlit'

/** How bright a street lantern's light is at an hour. */
function lantern(hour: number, sun: Sun, lampLights?: number): number {
  const { g, systems, lamps } = sunlit(hour, sun, lampLights)
  g.load(decor as never)
  const lamp = {
    id: 'decor:lamp',
    name: 'Фонарь',
    model: 'decor:lamp',
    price: 900,
    blocker: true,
    glow: { color: '#ffe9a8', size: 2.2, y: 1.5 },
    variants: [{ id: 'black', name: '', palette: { p: '#4a4a52' } }],
  }
  g.registry('decor:pieces').register(lamp as never, 'test')
  g.spawn({ decor: { piece: 'decor:lamp', variant: 'black' }, transform: { x: 5.5, y: 5, z: 5.5, rotY: 0 } })
  systems.glow!({ dt: 0.016 })
  return lamps[0] ?? 0
}

describe('a street lantern', () => {
  it('is out at noon and shines at midnight', () => {
    expect(lantern(12, EVEN)).toBe(0)
    expect(lantern(0, EVEN)).toBeGreaterThan(0.5)
  })

  it('lights the ground at the lowest level too, where rooms have only painted pools of light', () => {
    expect(lantern(0, EVEN, 0)).toBeGreaterThan(0.5)
    expect(lantern(12, EVEN, 0)).toBe(0)
  })

  it('shines after an early winter sunset, long before 18:00 on the clock', () => {
    expect(lantern(17.5, WINTER)).toBeGreaterThan(0)
  })

  it('is out while the sun is up, though the clock says evening', () => {
    expect(lantern(19.5, ISLAND)).toBe(0)
    expect(lantern(22, ISLAND)).toBeGreaterThan(0.5)
  })
})
