/**
 * The game's own characters go through everything they do, bone by bone: nothing jumps, planted soles stay where they
 * are, and it is the same motion at any frame rate.
 */
import { Vector3 } from 'three'
import { afterEach, expect, it, vi } from 'vitest'
import { follow, turned } from '../../../src/engine/models/motion'
import { cast, type Actor } from '../../helpers/cast'
import { play, type Motion } from '../../helpers/motion'

const flat = () => 0
/** A hero and three villagers of different builds. */
const WHO = ['player:boy', 'villagers:bublik', 'villagers:kolyuchka', 'villagers:ponchik']
/** Paces the clips were made for (blocks/s): the hero's walk, a villager's. */
const PACE = { hero: 2.4, villager: 3.1 }

afterEach(() => void vi.unstubAllGlobals())

/** Someone driven as the game does it: speeds up and brakes, the view turning after the way it goes. */
function driver(a: Actor, id: string) {
  const pace = id.startsWith('player') ? PACE.hero : PACE.villager
  const top = id.startsWith('player') ? 1 : 1.7 / 2.4
  let speed = 0
  let facing = 0
  const go =
    (want: number, to = 0) =>
    (_time: number, dt: number) => {
      speed += Math.max(-9 * dt, Math.min(6 * dt, want * top - speed))
      facing += turned(facing, to) * follow(0.1, dt)
      a.view.rotation.y = facing
      a.view.position.x += Math.sin(to) * speed * dt
      a.view.position.z += Math.cos(to) * speed * dt
      a.anim.gait(speed / pace, speed > 0.02 ? speed : undefined)
    }
  return go
}

it.each(WHO)(
  '%s goes, turns, stops and works without a jump, at 30, 60 and 144 frames a second',
  async (id) => {
    const rates = [30, 60, 144]
    // (an ear flicks by itself, quickly and at a moment of its own: no jump of the body)
    const actors = await cast(
      rates.map(() => id),
      false,
      1,
      { lively: 0 },
    )
    for (const [i, fps] of rates.entries()) {
      const dt = 1 / fps
      const a = actors[i]!
      const go = driver(a, id)
      /** Radians a bone may turn in a second: a knee that flipped went at 150 and more. */
      const calm = (what: string, m: Motion, most: number, creep = 0.03) => {
        expect(m.step.value / dt, `${what} at ${fps}: ${m.step.bone} at ${m.step.at.toFixed(2)} s`).toBeLessThan(most)
        expect(m.slip, `${what} at ${fps}: a planted sole crept`).toBeLessThan(creep)
      }
      play(a, 1, dt, go(0), flat)
      calm('standing', play(a, 4, dt, go(0), flat), 2, 0.002)
      calm('setting off', play(a, 0.6, dt, go(2.4), flat), 48)
      calm('walking', play(a, 2, dt, go(2.4), flat), 48)
      calm('running', play(a, 2, dt, go(3.3), flat), 66, 0.02 + dt)
      calm('stopping', play(a, 1, dt, go(0), flat), 75, 0.037)
      play(a, 0.7, dt, go(2.4), flat)
      // (how hard these are depends on where in the step they begin; the limits are over the worst of 24 such moments,
      // everyone here and all three rates: stopping 65 and 0.033, turning back 85 and 0.033, on the spot 58 and 0.029)
      // (at 30 frames a second one moment in 24 creeps 0.051: a frame there is half of the foot's way down)
      calm('turning back', play(a, 1.2, dt, go(2.4, Math.PI), flat), 95, fps === 30 ? 0.055 : 0.037)
      calm('turning on the spot', play(a, 1.5, dt, go(0, 1), flat), 70, 0.037)
      for (const move of ['chop', 'dig', 'cheer', 'pickup', 'shiver', 'stretch']) {
        expect(a.anim.once(move)).toBe(true)
        calm(move, play(a, a.anim.seconds(move)! + 0.3, dt, go(0, 1), flat), 36)
      }
      // something else in the middle of a move
      a.anim.once('chop')
      play(a, 0.3, dt, go(0, 1), flat)
      a.anim.rest('chop')
      calm('walking off with the axe up', play(a, 0.6, dt, go(2.4, 1), flat), 48)
      a.anim.once('cheer')
      play(a, 0.3, dt, go(0, 1), flat)
      a.anim.once('dig')
      calm('digging instead of cheering', play(a, 1, dt, go(0, 1), flat), 48)
      a.anim.dispose()
    }
  },
  60_000,
)

it('a blow stops the move for a moment and shakes the arms, then all is as it was', async () => {
  const a = (await cast(['player:boy']))[0]!
  const dt = 1 / 60
  const arm = a.bone('upper_armR')
  const swing = (jar: number) => {
    const turns: number[] = []
    a.anim.once('chop')
    play(a, a.anim.seconds('chop')! + 0.6, dt, (time) => {
      if (jar && Math.abs(time - a.anim.hit('chop')) < dt / 2) a.anim.jar(jar, 0.06)
      a.anim.gait(0)
      turns.push(arm.quaternion.angleTo(rest))
    })
    return turns
  }
  play(a, 1, dt, () => a.anim.gait(0))
  const rest = arm.quaternion.clone()
  const free = swing(0)
  const hit = swing(10)
  const apart = free.map((v, i) => Math.abs(v - hit[i]!))
  const at = Math.round(a.anim.hit('chop') / dt)
  expect(Math.max(...apart.slice(0, at))).toBeLessThan(0.06)
  expect(Math.max(...apart.slice(at, at + 15))).toBeGreaterThan(0.08)
  expect(Math.max(...apart.slice(-10))).toBeLessThan(0.06)
}, 20_000)

it('skids with both soles on the ground, and a tired one hangs the head', async () => {
  const [a, b] = (await cast(['player:boy', 'player:boy'])) as [Actor, Actor]
  const dt = 1 / 60
  let v = 0
  const go = (want: number, rate: number) => (_time: number, dt: number) => {
    v += (want - v) * rate * dt
    a.view.position.z += v * dt
    a.anim.gait(v / 2.4, v)
  }
  play(a, 1.5, dt, go(3.3, 6), flat)
  expect(a.anim.once('skid')).toBe(true)
  a.anim.slide(true)
  const m = play(a, 0.45, dt, go(0, 6.5), flat)
  expect(m.step.value / dt, m.step.bone).toBeLessThan(60)
  a.anim.slide(false)
  play(a, 1, dt, go(0, 6.5), flat)
  // (as high as one's head is)
  const head = (who: Actor) => who.bone('spine005').getWorldPosition(new Vector3()).z - who.view.position.z
  play(b, 1, dt, () => b.anim.gait(0), flat)
  const fresh = head(b)
  b.anim.tire(1)
  play(b, 5, dt, () => b.anim.gait(0), flat)
  expect(head(b)).toBeGreaterThan(fresh + 0.03)
}, 20_000)

it('far off every other frame is left out, and it keeps time', async () => {
  const [near, far] = (await cast(['player:boy', 'player:boy'])) as [Actor, Actor]
  for (const [a, off] of [
    [near, false],
    [far, true],
  ] as const) {
    a.anim.update(1 / 60, undefined, off)
    a.anim.once('chop')
    for (let i = 0; i < 20; i++) a.anim.update(1 / 60, undefined, off)
  }
  expect(far.bone('upper_armR').quaternion.angleTo(near.bone('upper_armR').quaternion)).toBeLessThan(0.35)
}, 20_000)
