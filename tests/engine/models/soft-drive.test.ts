/** Ears and tails that move by themselves: a tail wags when its owner is glad and only then, ears twitch now and then, each by itself. */
import { Bone, Group, type Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SoftDrive } from '../../../src/engine/models/softDrive'
import { SoftMotion } from '../../../src/engine/models/softMotion'
import { addSoftBones, type Hanging, type SoftPart } from '../../../src/engine/models/softParts'
import { cast, EVERYONE, type Actor } from '../../helpers/cast'
import { modelsOf, PACKS } from '../../helpers/models'

const DT = 1 / 60
const DEG = 180 / Math.PI
const base = { ramp: 0.8, edge: 0.3, mirror: false, bone: 'body' }
const tail: SoftPart = { ...base, from: [0, 1, -0.3], to: [0.2, 0.8, -0.8], size: [0.2, 0.2, 0.2], freq: 1.6, damp: 0.3, most: 22, wag: { deg: 15, freq: 2.2 } }
/** A beaver's: heavy, up and down. */
const paddle: SoftPart = { ...tail, to: [0, 0.8, -0.8], damp: 0.5, wag: { deg: 14, freq: 0.5, up: true } }
const ear: SoftPart = {
  ...base,
  from: [0.2, 1.6, 0],
  to: [0.3, 1.9, 0],
  size: [0.1, 0.1, 0.1],
  mirror: true,
  freq: 4,
  damp: 0.35,
  most: 14,
  twitch: { deg: 9, every: 8 },
}

/** Someone standing with these parts; the parent bone is turned as the files' bones are. */
function standing(...parts: SoftPart[]) {
  const scene = new Group()
  const body = new Bone()
  body.name = 'body'
  body.rotation.set(0.7, 0.3, -0.4)
  scene.add(body)
  const hung = addSoftBones(scene, parts)
  const motion = new SoftMotion(scene, hung, 5)
  /** Where the end of a part is off its rest: degrees to the left, up and forward, and in all. */
  const off = (h: Hanging) => {
    const inWorld = (v: Vector3) => v.applyQuaternion(h.object.parent!.getWorldQuaternion(h.object.quaternion.clone())).normalize()
    const rest = inWorld(h.tip.clone())
    const now = inWorld(h.tip.clone().applyQuaternion(h.object.quaternion))
    return { x: (now.x - rest.x) * DEG, y: (now.y - rest.y) * DEG, z: (now.z - rest.z) * DEG, all: now.angleTo(rest) * DEG }
  }
  const run = (seconds: number, each?: (t: number) => void, lively = 1, dt = DT) => {
    for (let t = 0; t < seconds; t += dt) {
      motion.update(dt, 1, lively)
      each?.(t)
    }
  }
  run(0.1)
  return { scene, motion, hung, off, run }
}

describe('a tail', () => {
  it('does not wag by itself', () => {
    const { hung, off, run } = standing(tail)
    let most = 0
    run(20, () => (most = Math.max(most, off(hung[0]!).all)))
    expect(most).toBeLessThan(1e-3)
  })

  it.each([
    ['a brush to the sides', tail],
    ['a short quick one', { ...tail, freq: 3, damp: 0.4, most: 14, wag: { deg: 10, freq: 4 } }],
    ['a heavy one up and down', paddle],
  ])('wags as far as it is told when glad, and is still again in 2.5 s: %s', (_, part) => {
    for (const dt of [1 / 30, DT, 1 / 120]) {
      const { hung, motion, off, run } = standing(part)
      motion.glad(1)
      let most = 0
      run(2.5, () => (most = Math.max(most, off(hung[0]!).all)), 1, dt)
      const { deg } = part.wag!
      expect(most).toBeGreaterThan(deg * 0.85)
      expect(most).toBeLessThan(deg * 1.15)
      expect(off(hung[0]!).all).toBeLessThan(deg * 0.1)
      let after = 0
      run(0.5)
      run(5, () => (after = Math.max(after, off(hung[0]!).all)), 1, dt)
      expect(after).toBeLessThan(0.5)
    }
  })

  it('goes both ways along the ground, or up and down', () => {
    const seen = (part: SoftPart) => {
      const { hung, motion, off, run } = standing(part)
      motion.glad(1)
      const at = { x: [0, 0], y: [0, 0] }
      run(2.5, () => {
        const o = off(hung[0]!)
        for (const k of ['x', 'y'] as const) at[k] = [Math.min(at[k][0]!, o[k]), Math.max(at[k][1]!, o[k])]
      })
      return at
    }
    const side = seen(tail)
    expect(side.x[0]).toBeLessThan(-8)
    expect(side.x[1]).toBeGreaterThan(8)
    expect(Math.max(-side.y[0]!, side.y[1]!)).toBeLessThan(2)
    const up = seen(paddle)
    expect(up.y[0]).toBeLessThan(-8)
    expect(up.y[1]).toBeGreaterThan(8)
    expect(Math.max(-up.x[0]!, up.x[1]!)).toBeLessThan(0.1)
  })

  it('wags less for less, never jerks, and one glad again goes on from where it is', () => {
    const { hung, motion, off, run } = standing(tail)
    motion.glad(0.4)
    let most = 0
    run(2.5, () => (most = Math.max(most, off(hung[0]!).all)))
    expect(most).toBeGreaterThan(15 * 0.4 * 0.8)
    expect(most).toBeLessThan(15 * 0.4 * 1.2)
    motion.glad(1)
    let was = off(hung[0]!).x
    let jerk = 0
    const watch = () => {
      const { x } = off(hung[0]!)
      jerk = Math.max(jerk, Math.abs(x - was))
      was = x
    }
    run(1.3, watch)
    // (a smaller joy takes nothing from a greater one)
    motion.glad(0.1)
    motion.glad(1)
    most = 0
    run(2, () => (watch(), (most = Math.max(most, off(hung[0]!).all))))
    expect(most).toBeGreaterThan(15 * 0.85)
    // 15° at 2.2 a second is at most 3.5° a frame
    expect(jerk).toBeLessThan(4.5)
  })

  it('does not wag with the knob at 0', () => {
    const { hung, motion, off, run } = standing(tail)
    motion.glad(1)
    let most = 0
    run(2, () => (most = Math.max(most, off(hung[0]!).all)), 0)
    expect(most).toBeLessThan(1e-3)
  })
})

describe('ears', () => {
  /** When each part began to twitch over so many seconds. */
  function flicks(seed: number, seconds: number, parts = 2) {
    const drive = new SoftDrive(
      Array.from({ length: parts }, () => ear),
      0.12,
      seed,
    )
    const starts: number[][] = Array.from({ length: parts }, () => [])
    const on = Array.from({ length: parts }, () => false)
    for (let t = 0; t < seconds; t += DT) {
      drive.step(DT)
      for (let i = 0; i < parts; i++) {
        const now = drive.flick(i) > 0
        if (now && !on[i]) starts[i]!.push(t)
        on[i] = now
      }
    }
    return starts
  }

  it('twitch once in `every` seconds on average, not by the clock, and never two at once', () => {
    const [left, right] = flicks(3, 4000)
    for (const s of [left!, right!]) {
      expect(4000 / s.length).toBeGreaterThan(8 * 0.9)
      expect(4000 / s.length).toBeLessThan(8 * 1.1)
      const waits = s.slice(1).map((t, i) => t - s[i]!)
      expect(Math.max(...waits) - Math.min(...waits)).toBeGreaterThan(6)
    }
    let near = Infinity
    for (const t of left!) for (const r of right!) near = Math.min(near, Math.abs(t - r))
    expect(near).toBeGreaterThan(0.3)
  })

  it('the same row for the same one, another for another', () => {
    expect(flicks(3, 60)).toEqual(flicks(3, 60))
    expect(flicks(3, 60)).not.toEqual(flicks(4, 60))
  })

  it('go back and return at once, about as far as told', () => {
    const { hung, off, run } = standing(ear)
    const most = [0, 0]
    let time = 0
    run(60, () => {
      hung.forEach((h, i) => (most[i] = Math.max(most[i]!, off(h).all)))
      if (off(hung[0]!).all > 1) time += DT
      if (off(hung[0]!).all > 5) expect(off(hung[0]!).z).toBeLessThan(0)
    })
    for (const m of most) {
      expect(m).toBeGreaterThan(9 * 0.75)
      expect(m).toBeLessThan(9 * 1.25)
    }
    expect(time).toBeLessThan(60 / 8)
  })
})

describe('on the characters', () => {
  afterEach(() => void vi.unstubAllGlobals())
  const tails = (a: Actor) => a.bones.filter((b) => b.name.startsWith('soft') && b.parent!.name === 'spine')
  /** The furthest a tail gets from where it hangs (degrees), and how deep anything soft goes under the ground, over 2.5 s. */
  const watch = (a: Actor) => {
    const [tail] = tails(a)
    const rest = tail?.quaternion.clone()
    let most = 0
    let deep = 0
    for (let i = 0; i < 150; i++) {
      a.play(DT)
      if (tail) most = Math.max(most, tail.quaternion.angleTo(rest!) * DEG)
      if (i % 6 === 0) deep = Math.max(deep, -Math.min(...a.points((b) => b.startsWith('soft'), 2).map((p) => p.y)))
    }
    return { most, deep }
  }

  it('one who sits at a desk twitches her ears there, now and then', async () => {
    const [mira] = await cast(['museum:mira'], true, 1, { breath: 0, sway: 0, glance: 0 })
    const ears = mira!.bones.filter((b) => b.name.startsWith('soft') && b.parent!.name === 'spine005')
    expect(ears).toHaveLength(2)
    /** How often some ear is off its place by more than half of what it is told to go, over two minutes. */
    let off = 0
    let frames = 0
    mira!.anim.loop('writing')
    mira!.play(2)
    const rest = ears.map((e) => e.quaternion.clone())
    for (let t = 0; t < 120; t += DT, frames++) {
      mira!.play(DT)
      if (ears.some((e, i) => e.quaternion.angleTo(rest[i]!) * DEG > 2.2)) off++
    }
    expect(off).toBeGreaterThan(20)
    expect(off).toBeLessThan(frames / 20)
  }, 60_000)

  it('everyone with a tail wags it for joy, and none goes under the ground', async () => {
    const wagging: string[] = []
    const mostOf = new Map(PACKS.flatMap((pack) => modelsOf(pack).map((m) => [m.id, m.skinned?.soft?.find((p) => p.wag)?.most] as const)))
    for (const a of await cast(EVERYONE, true, 1, { breath: 0, sway: 0, glance: 0 })) {
      a.anim.gait(0)
      a.play(1)
      const calm = watch(a)
      a.anim.glad(1)
      const glad = watch(a)
      if (glad.most > calm.most + 5) wagging.push(a.id)
      expect(glad.deep, a.id).toBeLessThan(0.04)
      const most = mostOf.get(a.id)
      if (most) expect(glad.most, a.id).toBeLessThanOrEqual(most + 0.1)
      // (…nor as they go, glad still)
      a.anim.gait(1, 2.4)
      a.anim.glad(1)
      expect(watch(a).deep, `${a.id}, walking`).toBeLessThan(0.04)
    }
    // (whoever has a tail)
    expect(wagging.sort()).toEqual([
      'events:koritsa',
      'events:myata',
      'events:pip',
      'museum:mira',
      'shop:tosha',
      'villagers:iriska',
      'villagers:khlyastik',
      'villagers:ponchik',
      'villagers:ryabinka',
      'workshops:iya',
      'workshops:lukyan',
      'workshops:runa',
    ])
  }, 60_000)
})
