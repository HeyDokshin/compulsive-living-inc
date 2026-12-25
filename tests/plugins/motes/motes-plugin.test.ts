/**
 * Motes as a plugin: how many drift in the air by the hour, the season and the weather — thickest in the
 * golden hours, a few at midday, none at night or in the rain — and hidden in rooms.
 */
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import motes from '../../../src/plugins/motes'
import { fakeGame, nothing } from '../../helpers/fakeApi'

type System = { id: string; run(ctx: { dt: number; time: number }): void }
type Shader = { uniforms: Record<string, { value: unknown }>; vertexShader: string; fragmentShader: string }
type Seasons = Record<'spring' | 'summer' | 'autumn' | 'winter', number>
type Config = { day: number; morning: number; evening: number; seasons: Seasons; seeds: { from: number; to: number; calm: number; seasons: Seasons } }

function withMotes() {
  const g = fakeGame()
  const systems: System[] = []
  const added: THREE.Points[] = []
  // the plugin's own settings, as it reads them
  let cfg!: Config
  Object.assign(g.api.config as object, { onChange: () => {}, define: (schema: { parse(v: unknown): Config }) => (cfg = schema.parse({})) })
  Object.assign(g.api, {
    systems: { add: (s: System) => void systems.push(s) },
    render: new Proxy(
      {
        three: THREE,
        add: <T extends THREE.Points>(o: T) => (added.push(o), o),
        stylize: <T>(m: T) => m,
        camera: { target: new THREE.Vector3(10, 5, 10), halfHeight: 3, camera: new THREE.PerspectiveCamera(22, 1.6) },
        pixelsPerBlock: 20,
        vegetationDensity: 1,
        weather: { gust: () => 1, direction: [1, 0] },
      },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  g.load(motes)
  // the uniforms are handed to the shader when it is compiled
  const compiled = (points: THREE.Points) => {
    const shader: Shader = { uniforms: {}, vertexShader: '', fragmentShader: '' }
    ;(points.material as THREE.PointsMaterial).onBeforeCompile(shader as never, null as never)
    return shader
  }
  const [points, seeds] = [added[0]!, added[1]!]
  const shaders = [compiled(points), compiled(seeds)]
  /** The share of motes (or of seeds: `layer` 1) shown at an hour. */
  const at = (hour: number, layer = 0) => {
    g.time.hour = hour
    systems.find((s) => s.id === 'drift')!.run({ dt: 0.1, time: 0 })
    return shaders[layer]!.uniforms['uAmount']!.value as number
  }
  return { ...g, cfg, points, seeds, at }
}

describe('motes plugin', () => {
  it('thickest in the golden hours, a few at midday, none at night or in the rain', () => {
    const m = withMotes() // summer
    const { day, morning, evening, seasons } = m.cfg
    const noon = (morning + evening) / 2
    // a few is fewer than all of them, and winter has fewer than summer
    expect(day).toBeGreaterThan(0)
    expect(day).toBeLessThan(seasons.summer)
    expect(seasons.winter).toBeLessThan(seasons.summer)
    expect(m.at(morning)).toBeCloseTo(seasons.summer)
    expect(m.at(noon)).toBeCloseTo(day * seasons.summer)
    expect(m.at(1)).toBe(0)
    m.time.season = 'winter'
    expect(m.at(morning)).toBeCloseTo(seasons.winter)
    m.services['weather:forecast'] = { current: () => ({ precipitation: 'rain', light: { sun: 0.4 } }), wind: () => 0.5 }
    expect(m.at(morning)).toBe(0)
  })

  it('summer seeds float all day in summer, not at night, in winter or in the rain', () => {
    const m = withMotes() // summer
    const seeds = m.cfg.seeds
    const noon = (seeds.from + seeds.to) / 2
    expect(seeds.seasons.summer).toBeGreaterThan(0)
    expect(seeds.seasons.winter).toBe(0)
    // (in puffs: few of them, then many)
    const shares = Array.from({ length: 600 }, () => m.at(noon, 1))
    expect(Math.min(...shares)).toBeCloseTo(seeds.calm * seeds.seasons.summer)
    expect(Math.max(...shares)).toBeGreaterThan(0.8 * seeds.seasons.summer)
    expect(m.at(1, 1)).toBe(0)
    m.time.season = 'winter'
    expect(m.at(noon, 1)).toBe(0)
    // none to show: not drawn at all
    expect(m.seeds.visible).toBe(false)
    m.time.season = 'summer'
    expect(m.at(noon, 1)).toBeGreaterThan(0)
    expect(m.seeds.visible).toBe(true)
    m.services['weather:forecast'] = { current: () => ({ precipitation: 'rain', light: { sun: 0.4 } }), wind: () => 0.5 }
    expect(m.at(noon, 1)).toBe(0)
  })

  it('hide in a room and come back outside', () => {
    const m = withMotes()
    m.events.emit('interior:changed', { id: 'house:home' } as never)
    expect(m.points.visible).toBe(false)
    expect(m.seeds.visible).toBe(false)
    m.events.emit('interior:changed', { id: null } as never)
    expect(m.points.visible).toBe(true)
    expect(m.seeds.visible).toBe(true)
  })
})
