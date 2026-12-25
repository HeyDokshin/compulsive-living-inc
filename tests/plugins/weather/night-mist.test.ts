import { describe, expect, it, vi } from 'vitest'
import type { PluginApi } from '../../../src/sdk'
import type { WeatherConfig } from '../../../src/plugins/weather/config'
import { NightMist } from '../../../src/plugins/weather/nightMist'

function setup() {
  const trees: Array<{ transform: { x: number; z: number } }> = []
  const laid = vi.fn<(map: { data: Uint8Array }) => void>()
  /** The clock, and the hour of light (the sun up at 6, down at 18). */
  const time = { hour: 0, sunHour: 0 }
  const interiors: { current: string | null } = { current: null }
  const api = {
    interiors,
    world: { sizeX: 8, sizeZ: 8, surfaceY: () => 8, getBlock: () => 'core:grass' },
    registry: () => ({ resolve: () => [] }),
    entities: { query: () => trees },
    render: { weather: { mistPools: laid } },
    time,
  } as unknown as PluginApi
  const pools = { around: 2, hollow: 1, shore: 2, trees: 1, forest: 1, gather: 20, full: 22, lift: 6, gone: 8, calm: 0.5, most: 1 }
  return { night: new NightMist(api, { pools } as unknown as WeatherConfig), laid, trees, interiors, time }
}

describe('the night mist map', () => {
  it('waits for the open sky, so a room is never taken for the island', () => {
    const { night, laid } = setup()
    night.amount(0, 0, 0)
    night.stale()
    night.amount(0, 0, 0)
    expect(laid).not.toHaveBeenCalled()
    night.amount(0, 0, 1)
    night.amount(0, 0, 1)
    expect(laid).toHaveBeenCalledTimes(1)
  })

  it('waits for the island: an islet is under the open sky, but another world', () => {
    const { night, laid, interiors } = setup()
    interiors.current = 'expeditions:caves'
    night.amount(0, 0, 1)
    expect(laid).not.toHaveBeenCalled()
    interiors.current = null
    night.amount(0, 0, 1)
    expect(laid).toHaveBeenCalledTimes(1)
  })

  it('is worked out again when the island has changed, with the trees there are by then', () => {
    const { night, laid, trees } = setup()
    night.amount(0, 0, 1)
    expect(Math.max(...laid.mock.calls[0]![0].data)).toBe(0)
    trees.push({ transform: { x: 3.5, z: 3.5 } })
    night.stale()
    night.amount(0, 0, 1)
    expect(Math.max(...laid.mock.calls[1]![0].data)).toBeGreaterThan(0)
  })

  it('gathers after the sunset and lifts after the sunrise, whatever the clock says', () => {
    const { night, time } = setup()
    // a winter morning at 8:00, the sun not up yet
    Object.assign(time, { hour: 8, sunHour: 5.6 })
    expect(night.amount(0, 0, 1)).toBe(1)
    // a summer evening at 21:00, the sun still up
    Object.assign(time, { hour: 21, sunHour: 17.6 })
    expect(night.amount(0, 0, 1)).toBe(0)
  })
})
