/**
 * Puffs as a plugin: walkers breathe in the cold and not in the warmth, the wet ground steams in the sun, and a
 * room's air is its own — the puffs outside are gone there, and none are made.
 */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import puffs from '../../../src/plugins/puffs'
import { fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }

function withPuffs(weather: { temp: number | null; wet?: number; rain?: boolean }) {
  const g = fakeGame()
  const systems: System[] = []
  const added: THREE.Points[] = []
  Object.assign(g.api.config as object, { onChange: () => {} })
  Object.assign(g.api, {
    systems: { add: (s: System) => void systems.push(s) },
    onDispose: () => {},
    render: new Proxy(
      {
        three: THREE,
        add: <T extends THREE.Points>(o: T) => (added.push(o), o),
        stylize: <T>(m: T) => m,
        camera: { target: new THREE.Vector3(10, 5, 10) },
        pixelsPerBlock: 20,
        weather: { direction: [1, 0] },
      },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  g.services['weather:forecast'] = {
    current: () => ({ precipitation: weather.rain ? 'rain' : 'none', light: { sun: 1 } }),
    wind: () => 0.3,
    temperature: () => weather.temp,
    ground: () => ({ wet: weather.wet ?? 0, frost: 0 }),
  }
  g.spawn({ biped: {}, transform: { x: 10.5, y: 4, z: 10.5, rotY: 0 } })
  g.load(puffs)
  const points = added[0]!
  /** The most puffs drawn at once over `seconds` more of the game. */
  const after = (seconds: number) => {
    let most = 0
    for (let t = 0; t < seconds; t += 0.1) {
      systems.find((s) => s.id === 'air')!.run({ dt: 0.1, time: 0 })
      most = Math.max(most, points.geometry.drawRange.count)
    }
    return most
  }
  return { ...g, points, after }
}

describe('puffs plugin', () => {
  it('a walker breathes in the frost, and not in the warmth', () => {
    expect(withPuffs({ temp: -8 }).after(8)).toBeGreaterThan(0)
    expect(withPuffs({ temp: 18 }).after(8)).toBe(0)
  })

  it('wet ground steams in the sun, not under the rain', () => {
    const sunny = withPuffs({ temp: 18, wet: 0.9 })
    sunny.time.hour = 12
    expect(sunny.after(2)).toBeGreaterThan(5)
    const rain = withPuffs({ temp: 18, wet: 0.9, rain: true })
    rain.time.hour = 12
    expect(rain.after(2)).toBe(0)
  })

  it('in a room there are none, and none are made', () => {
    const p = withPuffs({ temp: -8 })
    expect(p.after(8)).toBeGreaterThan(0)
    p.events.emit('interior:changed', { id: 'house:home' } as never)
    expect(p.points.visible).toBe(false)
    expect(p.points.geometry.drawRange.count).toBe(0)
    expect(p.after(8)).toBe(0)
  })
})
