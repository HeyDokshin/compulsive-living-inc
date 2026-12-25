/**
 * The night as a plugin: stars in the water at night (not by day, not indoors, fewer under clouds), and
 * fireflies only in their months, at their hours, outdoors and in the dry.
 */
import * as THREE from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import night from '../../../src/plugins/night'
import { fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Weather = { light: { sun: number }; precipitation: string }

// the fireflies' glow is painted on a canvas when the plugin is set up; other test files get the real `document` back
// (put back after every test: `unstubGlobals` in vite.config.ts)
beforeEach(() => void vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) }))

function withNight() {
  const g = fakeGame()
  const systems: System[] = []
  const added: THREE.Object3D[] = []
  const cover = { stars: -1 }
  const clock = { hour: 12, month: 0 }
  const interiors = { outdoors: true }
  // the plugin's own settings, as it reads them
  let cfg!: { stars: number }
  Object.assign(g.api.config as object, { define: (schema: { parse(v: unknown): typeof cfg }) => (cfg = schema.parse({})) })
  Object.defineProperty(g.api.time, 'hour', { get: () => clock.hour })
  Object.assign(g.api.time as object, { now: () => ({ month: clock.month }) })
  Object.assign(g.api, {
    interiors,
    engineConfig: { time: { hemisphere: 'north' } },
    systems: { add: (s: System) => void systems.push(s) },
    render: new Proxy(
      {
        three: THREE,
        add: <T extends THREE.Object3D>(o: T) => (added.push(o), o),
        stylize: <T>(m: T) => m,
        weather: { set: (c: { stars: number }) => void (cover.stars = c.stars) },
        camera: { target: new THREE.Vector3(10, 5, 10), halfHeight: 3, camera: new THREE.PerspectiveCamera(22, 1.6) },
        pixelsPerBlock: 20,
      },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  g.load(night)
  const fireflies = added.find((o) => o.name === 'night:fireflies')!
  const run = (dt = 1) => systems.find((s) => s.id === 'night')!.run({ dt, time: 0 })
  const weather = (w: Weather) => (g.services['weather:forecast'] = { current: () => w })
  return { ...g, cfg, cover, clock, interiors, fireflies, run, weather }
}

describe('night plugin', () => {
  it('stars show at night, not by day, not indoors, and dimmer under clouds', () => {
    const n = withNight()
    n.run()
    expect(n.cover.stars).toBe(0)
    n.clock.hour = 1
    n.run()
    expect(n.cfg.stars).toBeGreaterThan(0)
    expect(n.cover.stars).toBeCloseTo(n.cfg.stars)
    n.weather({ light: { sun: 0.5 }, precipitation: 'none' })
    n.run()
    expect(n.cover.stars).toBeCloseTo(n.cfg.stars * 0.5)
    n.interiors.outdoors = false
    n.run()
    expect(n.cover.stars).toBe(0)
  })

  it('fireflies come out on a summer night, not in winter nor in the rain', () => {
    const n = withNight()
    n.clock.hour = 22
    n.clock.month = 0 // January
    n.run()
    expect(n.fireflies.visible).toBe(false)
    n.clock.month = 6 // July
    n.run()
    expect(n.fireflies.visible).toBe(true)
    // rain: they fade away
    n.weather({ light: { sun: 0 }, precipitation: 'rain' })
    for (let i = 0; i < 10; i++) n.run()
    expect(n.fireflies.visible).toBe(false)
  })
})
