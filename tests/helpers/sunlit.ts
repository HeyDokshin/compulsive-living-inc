/**
 * A real plugin at an hour of the clock, with the sun rising and setting when a test says (they come from the weather,
 * see `api.time.sunHour`): over the fake API and the real three.js, with what the plugin drew and lit kept for a look.
 */
import * as THREE from 'three'
import { quietPage } from '../../src/engine/headless/quiet'
import { sunHour } from '../../src/engine/render/dayCycle'
import { fakeGame, nothing } from './fakeApi'

export interface Sun {
  sunrise: number
  sunset: number
}
/** The day the light keys are written for; an island without a forecast; a day in December. */
export const EVEN: Sun = { sunrise: 6, sunset: 18 }
export const ISLAND: Sun = { sunrise: 6, sunset: 20 }
export const WINTER: Sun = { sunrise: 8.5, sunset: 16 }

const or = <T extends object>(o: T): T => new Proxy(o, { get: (t, k) => (k in t ? t[k as never] : nothing) })

/** `lampLights`: how many real lights the quality level gives the lamps of a room. */
export function sunlit(hour: number, sun: Sun, lampLights = 4) {
  quietPage()
  const g = fakeGame()
  const systems: Record<string, (c: { dt: number }) => void> = {}
  const drawn: THREE.Object3D[] = []
  /** Strength of each real lamp light asked for. */
  const lamps: number[] = []
  const render = or({
    three: THREE,
    add: (o: THREE.Object3D) => (drawn.push(o), o),
    stylize: (m: unknown) => m,
    models: or({ voxel: () => new THREE.Group(), rig: () => new THREE.Group(), character: () => new THREE.Group(), still: () => new THREE.Group() }),
    camera: { camera: new THREE.PerspectiveCamera(), target: new THREE.Vector3(1, 1, 1), targetYaw: 45, viewYaw: 45, shotWeight: 0, room: () => () => {} },
    ground: or({ lift: () => 0, addTreads: () => () => {} }),
    lights: { max: lampLights, reflect: () => () => {}, add: (_x: number, _y: number, _z: number, _c: unknown, strength: number) => void lamps.push(strength) },
    views: or({ setModel: (e: { model?: unknown }, model: unknown) => void (e.model = model) }),
  })
  Object.assign(g.api, {
    time: or({ ...g.time, hour, sunHour: sunHour(hour, sun.sunrise, sun.sunset), now: () => ({ hour }) }),
    config: { define: (s: { parse(v: unknown): unknown }) => s.parse({}), onChange: () => {} },
    systems: { add: (s: { id: string; run(c: { dt: number }): void }) => void (systems[s.id] = s.run) },
    render,
  })
  return { g, systems, drawn, lamps }
}
