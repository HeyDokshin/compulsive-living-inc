import { afterAll, it, expect, vi } from 'vitest'
import JSON5 from 'json5'
import { Vector3 } from 'three'
import {
  CRAFTS,
  LOOM,
  WITHY,
  contact,
  craftPose,
  freshCraft,
  freshPose,
  freshSpot,
  stepCraft,
  type CraftKind,
  type CraftPose,
} from '../../../src/plugins/workshops/craft'
import { EngineConfigSchema } from '../../../src/engine/engineConfig'
import { config } from '../../../src/plugins/workshops'
import { aisleOffset } from '../../../src/plugins/workshops/rooms'
import { tradeSchema } from '../../../src/plugins/workshops/progress'
import { cast, deepIn, handOf, MENTORS, type Actor } from '../../helpers/cast'
import { repoText } from '../../helpers/content'

vi.setConfig({ testTimeout: 60_000 })
afterAll(() => void vi.unstubAllGlobals())

const kinds = Object.keys(CRAFTS) as CraftKind[]
// (the pace the mentors work at in the game)
const pace = config.parse({}).craft
const dt = 1 / 60
const values = (p: CraftPose) => [p.work, p.spin, p.slide]
const trades = tradeSchema.array().parse(JSON5.parse(repoText('content/workshops/workshops.trades.json5')))
/** The mentors who are characters already, each from both files, with their craft. */
const atWork = async (): Promise<[string, CraftKind, Actor][]> => {
  const list: [string, CraftKind, Actor][] = []
  const skinned = trades.filter((t) => MENTORS.includes(t.mentor))
  for (const light of [false, true]) {
    const actors = await cast(
      skinned.map((t) => t.mentor),
      light,
    )
    for (const [i, a] of actors.entries()) list.push([`${a.id}${light ? ', light' : ''}`, skinned[i]!.craft, a])
  }
  return list
}

it('lets go of the tool no sooner than the engine has taken the hands off it', () => {
  expect(pace.letGo).toBeGreaterThanOrEqual(EngineConfigSchema.parse({}).render.characters.blend)
})

it('keeps both hands on the tool through the whole cycle of every craft', async () => {
  const everyone = await atWork()
  // (the three of them, each from both files)
  expect(everyone).toHaveLength(6)
  for (const [who, kind, a] of everyone) {
    const pose = freshPose()
    const [left, right] = [freshSpot(), freshSpot()]
    const at = (phase: number) => {
      craftPose(kind, { phase, hold: 0, turns: 0 }, pose)
      contact(kind, pose, 1, left)
      contact(kind, pose, -1, right)
    }
    at(0)
    a.anim.gait(0)
    a.anim.hands(left, right)
    a.play(1)
    const most = [0, 0]
    for (let i = 0; i <= 200; i++) {
      at(i / 200)
      a.anim.update(pace.cycle / 200)
      a.anim.handGap.forEach((g, side) => (most[side] = Math.max(most[side]!, g)))
    }
    expect(most[0], `${who}, left`).toBeLessThan(0.05)
    expect(most[1], `${who}, right`).toBeLessThan(0.05)
  }
})

it('takes hold of the tool and lets go of it without a jerk', async () => {
  /** The furthest a hand goes in a frame (blocks): a quick hand's five blocks a second. */
  const STEP = 0.08
  for (const [who, kind, a] of await atWork()) {
    const pose = craftPose(kind, freshCraft(), freshPose())
    const spots = [contact(kind, pose, 1, freshSpot()), contact(kind, pose, -1, freshSpot())] as const
    const hands = (['L', 'R'] as const).map((side) => a.bone(`hand${side}`))
    const at = () => hands.map((h) => h.getWorldPosition(new Vector3()))
    /** The longest step over a second. */
    const longest = () => {
      let [was, most] = [at(), 0]
      for (let i = 0; i < 60; i++) {
        a.play(dt)
        const now = at()
        most = Math.max(most, ...now.map((p, k) => p.distanceTo(was[k]!)))
        was = now
      }
      return most
    }
    a.anim.gait(0)
    a.play(1)
    a.anim.hands(...spots)
    expect(longest(), `${who}, taking hold`).toBeLessThan(STEP)
    a.anim.hands(null, null)
    expect(longest(), `${who}, letting go`).toBeLessThan(STEP)
  }
})

it('leaves the mentor room before the tool: nobody stands in it, and no hand goes into the body', async () => {
  const rigs = JSON5.parse(repoText('content/workshops/rigs.json5')) as { id: string; scale: number; parts: { name: string; pivot: number[] }[] }[]
  for (const [who, kind, a] of await atWork()) {
    const pose = craftPose(kind, freshCraft(), freshPose())
    a.anim.gait(0)
    a.anim.hands(contact(kind, pose, 1, freshSpot()), contact(kind, pose, -1, freshSpot()))
    a.play(1)
    const rig = rigs.find((r) => r.id === trades.find((t) => t.craft === kind)!.tool)!
    // its near side: as far from the middle as the base reaches
    const edge = CRAFTS[kind].at - rig.parts.find((p) => p.name === 'base')!.pivot[2]! * rig.scale
    const trunk = a.points((b) => /^(spine|thigh|shin|foot)/.test(b)).filter((p) => p.y < CRAFTS[kind].workAt && Math.abs(p.x) < 0.25)
    expect(Math.max(...trunk.map((p) => p.z)), who).toBeLessThan(edge + 0.02)
    // …and behind the counter they turn all the way round
    expect(Math.max(...a.points().map((p) => Math.hypot(p.x, p.z))), who).toBeLessThan(0.5 + aisleOffset)
    const body = a.points((b) => /^spine(00[123])?$/.test(b), 2)
    for (const side of ['L', 'R'] as const) expect(deepIn(body, handOf(a, side)), `${who}, ${side}`).toBeLessThan(0.065)
  }
})

it('moves the tool: the wall rises, the shuttle crosses, the withy bends', () => {
  const pose = freshPose()
  const at = (kind: CraftKind, phase: number) => ({ ...craftPose(kind, { phase, hold: 0, turns: 0 }, pose) })
  expect(at('throw', 0.6).work - at('throw', 0).work).toBeGreaterThan(0.8)
  expect(at('weave', 0.25).slide).toBeGreaterThan(0.9)
  expect(at('weave', 0.75).slide).toBeLessThan(-0.9)
  expect(at('plait', 0.5).work - at('plait', 0).work).toBeGreaterThan(0.9)
})

it('loops without a jump from the end of a cycle to its start', () => {
  for (const kind of kinds) {
    const a = values(craftPose(kind, { phase: 0.9999, hold: 0, turns: 0 }, freshPose()))
    const b = values(craftPose(kind, { phase: 0, hold: 0, turns: 0 }, freshPose()))
    // the wheel has turned whole turns by then
    a[1] = b[1] = 0
    a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${kind} #${i}`).toBeLessThan(0.02))
  }
})

it('stops at the start, the middle and the end of a cycle without a sudden move, and picks up where it stopped', () => {
  for (const kind of kinds)
    for (const start of [0.02, 0.5, 0.97]) {
      const s = freshCraft()
      s.hold = 0
      s.phase = start
      const pose = freshPose()
      let prev = values(craftPose(kind, s, pose))
      const walk = (seconds: number, stopped: boolean) => {
        for (let t = 0; t < seconds; t += dt) {
          stepCraft(s, dt, stopped, pace)
          const now = values(craftPose(kind, s, pose))
          // the wheel's own turning aside, nothing moves faster than the work itself does
          now.forEach((v, i) => i !== 1 && expect(Math.abs(v - prev[i]!), `${kind} from ${start} #${i}`).toBeLessThan(0.06))
          prev = now
        }
      }
      walk(3, true)
      expect(s.hold).toBeGreaterThan(0.99)
      const stopped = s.phase
      const spin = pose.spin
      walk(1, true)
      // the tool stands still
      expect(s.phase).toBe(stopped)
      expect(pose.spin).toBe(spin)
      walk(0.2, false)
      expect(s.phase).toBeGreaterThan(stopped - 1e-9 + (stopped > 0.9 ? -1 : 0))
      walk(3, false)
      expect(s.hold).toBeLessThan(0.01)
    }
})

it('is made for the tools as they are drawn', () => {
  const rigs = JSON5.parse(repoText('content/workshops/rigs.json5')) as Array<{
    id: string
    scale: number
    parts: Array<{ name: string; at: [number, number, number]; parent?: string }>
  }>
  expect(new Set(trades.map((t) => t.craft)).size).toBe(3)
  for (const t of trades) {
    const tool = rigs.find((r) => r.id === t.tool)!
    const part = (name: string) => tool.parts.find((p) => p.name === name)!
    expect(part('work').at[1] * tool.scale, t.tool).toBeCloseTo(CRAFTS[t.craft].workAt, 3)
    if (t.craft === 'weave') expect(part('beam').at[2] * tool.scale).toBeCloseTo(LOOM.beam, 3)
    if (t.craft === 'plait') expect(part('work').at[0] * tool.scale).toBeCloseTo(WITHY.x, 3)
  }
})
