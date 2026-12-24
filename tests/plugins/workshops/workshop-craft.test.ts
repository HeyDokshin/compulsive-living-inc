import { it, expect } from 'vitest'
import JSON5 from 'json5'
import {
  CRAFTS,
  MENTOR,
  craftPose,
  freshCraft,
  freshPose,
  headTurn,
  pawGap,
  stepCraft,
  type CraftKind,
  type CraftPose,
} from '../../../src/plugins/workshops/craft'
import { config } from '../../../src/plugins/workshops'
import { tradeSchema } from '../../../src/plugins/workshops/progress'
import { repoText } from '../../helpers/content'

const kinds = Object.keys(CRAFTS) as CraftKind[]
// (the pace the mentors work at in the game)
const pace = config.parse({}).craft
const dt = 1 / 60
const values = (p: CraftPose) => [p.armL.pitch, p.armL.spread, p.armR.pitch, p.armR.spread, p.lean, p.work, p.spin, p.slide, p.nod]

it('keeps both paws on the tool through the whole cycle of every craft', () => {
  for (const kind of kinds) {
    const pose = freshPose()
    for (let i = 0; i <= 200; i++) {
      craftPose(kind, { phase: i / 200, hold: 0, turns: 0 }, pose)
      expect(pawGap(kind, pose, -1), `${kind} left at ${i}`).toBeLessThan(0.045)
      expect(pawGap(kind, pose, 1), `${kind} right at ${i}`).toBeLessThan(0.045)
    }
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
    a[6] = b[6] = 0
    a.forEach((v, i) => expect(Math.abs(v - b[i]!), `${kind} #${i}`).toBeLessThan(0.02))
  }
})

it('stops for a talk at the start, the middle and the end of a cycle without a sudden move, and picks up where it stopped', () => {
  for (const kind of kinds)
    for (const start of [0.02, 0.5, 0.97]) {
      const s = freshCraft()
      s.phase = start
      const pose = freshPose()
      let prev = values(craftPose(kind, s, pose))
      const walk = (seconds: number, talking: boolean) => {
        for (let t = 0; t < seconds; t += dt) {
          stepCraft(s, dt, talking, pace)
          const now = values(craftPose(kind, s, pose))
          // the wheel's own turning aside, nothing moves faster than the work itself does
          now.forEach((v, i) => i !== 6 && expect(Math.abs(v - prev[i]!), `${kind} from ${start} #${i}`).toBeLessThan(0.06))
          expect(pawGap(kind, pose, -1)).toBeLessThan(0.045)
          expect(pawGap(kind, pose, 1)).toBeLessThan(0.045)
          prev = now
        }
      }
      walk(3, true)
      expect(s.hold).toBeGreaterThan(0.99)
      const stopped = s.phase
      const spin = pose.spin
      walk(1, true)
      // the tool stands still while they talk
      expect(s.phase).toBe(stopped)
      expect(pose.spin).toBe(spin)
      walk(0.2, false)
      expect(s.phase).toBeGreaterThan(stopped - 1e-9 + (stopped > 0.9 ? -1 : 0))
      walk(3, false)
      expect(s.hold).toBeLessThan(0.01)
    }
})

it('turns the head to the hero as far as a neck goes and leaves the rest to the body', () => {
  const out = { head: 0, body: 0 }
  headTurn(0.5, 1, out)
  expect(out).toEqual({ head: 0.5, body: 0 })
  headTurn(-2, 1, out)
  expect(out.head).toBe(-1)
  expect(out.body).toBeCloseTo(-1)
  // the short way round
  headTurn(Math.PI * 1.9, 1, out)
  expect(out.head).toBeCloseTo(-Math.PI * 0.1)
})

it('is made for the mentors and tools as they are drawn', () => {
  const rigs = JSON5.parse(repoText('content/workshops/rigs.json5')) as Array<{
    id: string
    scale: number
    parts: Array<{ name: string; at: [number, number, number]; parent?: string }>
  }>
  const trades = tradeSchema.array().parse(JSON5.parse(repoText('content/workshops/workshops.trades.json5')))
  expect(new Set(trades.map((t) => t.craft)).size).toBe(3)
  for (const t of trades) {
    const rig = rigs.find((r) => r.id === t.mentor)!
    expect(rig.parts.map((p) => p.name).sort()).toEqual(['armL', 'armR', 'body', 'head'])
    for (const [name, side] of [
      ['armL', -1],
      ['armR', 1],
    ] as const) {
      const at = rig.parts.find((p) => p.name === name)!.at
      expect(at[0] * rig.scale).toBeCloseTo(side * MENTOR.shoulder.x, 3)
      expect(at[1] * rig.scale).toBeCloseTo(MENTOR.shoulder.y, 3)
      expect(at[2] * rig.scale).toBeCloseTo(MENTOR.shoulder.z, 3)
    }
    const tool = rigs.find((r) => r.id === t.tool)!
    const work = tool.parts.find((p) => p.name === 'work')!
    expect(work.at[1] * tool.scale, t.tool).toBeCloseTo(CRAFTS[t.craft].workAt, 3)
  }
})
