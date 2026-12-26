/** Up and down the steepest flights of the house nobody's knees snap, and the first steps of a run are as smooth as the rest. */
import { afterEach, expect, it, vi } from 'vitest'
import { Config } from '../../../src/plugins/house/config'
import { cast } from '../../helpers/cast'
import { play } from '../../helpers/motion'

const FPS = 60
const { stairPace, stairLegs, stairEase } = Config.parse({})
afterEach(() => void vi.unstubAllGlobals())

/** Five cells of stairs, three treads in each, `rise` blocks a cell. */
const flight = (rise: number) => (_x: number, z: number) =>
  rise > 0 ? Math.min(5 * rise, Math.max(0, Math.floor(z * 3 + 1) / 3) * rise) : Math.max(5 * rise, Math.min(0, (Math.floor(z * 3) / 3) * rise))

it.each([0.6, 0.75, -0.6, -0.75])(
  'walks a flight of %s blocks a cell',
  async (rise) => {
    for (const a of await cast(['player:boy', 'villagers:bublik'])) {
      const ground = flight(rise)
      a.view.position.z = -0.5
      play(a, 0.9, 1 / FPS, () => a.anim.gait(0), ground)
      let v = 0
      const m = play(
        a,
        3,
        1 / FPS,
        (_time, dt) => {
          v += (1 / stairPace - v) * Math.min(1, dt / stairEase)
          const z = (a.view.position.z += v * dt)
          a.view.position.y = Math.max(0, Math.min(5, z)) * rise
          a.anim.gait(stairLegs, v)
        },
        ground,
      )
      // (it was up to 1.7)
      expect(m.step.value, `${a.id}: ${m.step.bone} at ${m.step.at.toFixed(2)} s`).toBeLessThan(0.9)
      expect(m.slip, `${a.id}: a planted sole crept`).toBeLessThan(0.04)
      a.anim.dispose()
    }
  },
  30_000,
)

it('sets off at a run from wherever in its breath it stood', async () => {
  for (const [k, a] of (await cast(Array.from({ length: 8 }, () => 'player:boy'))).entries()) {
    play(a, 0.8 + k * 0.14, 1 / FPS, () => a.anim.gait(0), flight(0))
    let v = 0
    const m = play(
      a,
      0.9,
      1 / FPS,
      (_time, dt) => {
        v += (3.3 - v) * Math.min(1, 6 * dt)
        a.view.position.z += v * dt
        a.anim.gait(v / 2.4, v)
      },
      () => 0,
    )
    expect(m.step.value, `${m.step.bone} at ${m.step.at.toFixed(2)} s`).toBeLessThan(0.6)
    a.anim.dispose()
  }
}, 30_000)
