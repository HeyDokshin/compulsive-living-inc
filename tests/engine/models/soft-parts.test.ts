/** Ears, tails, bags and hems: which of the body goes with them, and how they trail behind it. */
import { Bone, BufferAttribute, BufferGeometry, Group, Matrix4, MeshBasicMaterial, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { addSoftBones, softShare, type SoftPart } from '../../../src/engine/models/softParts'
import { SoftMotion } from '../../../src/engine/models/softMotion'
import type { Blending } from '../../../src/engine/models/skinnedTypes'
import { gustWave, WIND_DIR } from '../../../src/engine/render/wind'
import { cast, EVERYONE } from '../../helpers/cast'
import { modelsOf, PACKS } from '../../helpers/models'

const ear: SoftPart = { bone: 'head', from: [0, 1, 0], to: [0, 2, 0], size: [0.2, 0.2, 0.1], mirror: false, ramp: 0.5, edge: 0.3, freq: 3, damp: 0.3, most: 25 }

describe('what goes with a soft part', () => {
  it('is nothing behind its root, all of it past the ramp, nothing beside it', () => {
    expect(softShare(ear, 0, 0.9, 0)).toBe(0)
    expect(softShare(ear, 0, 1, 0)).toBe(0)
    expect(softShare(ear, 0, 1.25, 0)).toBeCloseTo(0.5)
    expect(softShare(ear, 0, 1.6, 0)).toBe(1)
    expect(softShare(ear, 0.19, 1.6, 0)).toBe(1)
    expect(softShare(ear, 0.4, 1.6, 0)).toBe(0)
    // thinner from front to back
    expect(softShare(ear, 0, 1.6, 0.19)).toBe(0)
  })
})

/** A head at 1 with vertices up a pole through it, each held by the head and the neck. */
function figure() {
  const scene = new Group()
  const neck = new Bone()
  neck.name = 'neck'
  neck.position.y = 0.5
  const head = new Bone()
  head.name = 'head'
  head.position.y = 0.4
  // the file's bones are turned any way they like
  head.rotation.x = 0.7
  neck.add(head)
  scene.add(neck)
  scene.updateMatrixWorld(true)
  const heights = [0.5, 1, 1.25, 1.9]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(heights.flatMap((y) => [0, y, 0])), 3))
  geometry.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(heights.flatMap(() => [1, 0, 0, 0])), 4))
  geometry.setAttribute('skinWeight', new BufferAttribute(new Float32Array(heights.flatMap(() => [0.75, 0.25, 0, 0])), 4))
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial())
  mesh.bind(new Skeleton([neck, head]), new Matrix4())
  scene.add(mesh)
  scene.updateMatrixWorld(true)
  return { scene, head, mesh }
}
const at = (mesh: SkinnedMesh, i: number) => mesh.getVertexPosition(i, new Vector3())

describe('a bone for a soft part', () => {
  it('leaves the body as it was, takes its own share and bends it', () => {
    const { scene, mesh } = figure()
    const before = [0, 1, 2, 3].map((i) => at(mesh, i))
    const [bone] = addSoftBones(scene, [ear])
    scene.updateMatrixWorld(true)
    before.forEach((p, i) => expect(at(mesh, i).distanceTo(p)).toBeLessThan(1e-5))
    const { skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < 4; i++) {
      const sum = [0, 1, 2, 3].reduce((s, c) => s + skinWeight!.getComponent(i, c), 0)
      expect(sum).toBeCloseTo(1)
    }
    // turned a quarter to the side: the tip goes over, the root stays
    const over = new Vector3(1, 0, 0).cross(bone!.tip).normalize()
    bone!.object.quaternion.premultiply(new Quaternion().setFromAxisAngle(over, Math.PI / 2))
    scene.updateMatrixWorld(true)
    expect(at(mesh, 0).distanceTo(before[0]!)).toBeLessThan(1e-5)
    expect(at(mesh, 1).distanceTo(before[1]!)).toBeLessThan(1e-5)
    expect(at(mesh, 3).y).toBeCloseTo(1)
  })

  it('comes in a pair when mirrored', () => {
    const { scene } = figure()
    const pair = addSoftBones(scene, [{ ...ear, from: [0.3, 1, 0], to: [0.5, 2, 0], mirror: true }])
    const x = pair.map((p) => scene.worldToLocal(p.object.getWorldPosition(new Vector3())).x)
    expect(x[0]).toBeCloseTo(0.3)
    expect(x[1]).toBeCloseTo(-0.3)
    expect(pair[1]!.tip.x).toBeCloseTo(-pair[0]!.tip.x)
  })

  it('is not made on a bone the body has not got', () => {
    expect(addSoftBones(figure().scene, [{ ...ear, bone: 'tail' }])).toHaveLength(0)
  })
})

describe('how it moves', () => {
  /** An ear on a body that goes where the test puts it. */
  function worn(strength = 1) {
    const { scene } = figure()
    const parts = addSoftBones(scene, [ear])
    const motion = new SoftMotion(scene, parts)
    const rest = parts[0]!.object.quaternion.clone()
    const bend = () => (parts[0]!.object.quaternion.angleTo(rest) * 180) / Math.PI
    const step = (dt: number, x = 0) => {
      scene.position.x += x
      motion.update(dt, strength)
      return bend()
    }
    return { scene, step, bend }
  }

  it('stands still on someone standing', () => {
    const { step } = worn()
    for (let i = 0; i < 30; i++) expect(step(1 / 60)).toBeLessThan(1e-3)
  })

  it('stays behind when one sets off, swings on when one stops, and comes to rest', () => {
    const { step, scene } = worn()
    step(1 / 60)
    let most = 0
    for (let i = 0; i < 12; i++) most = Math.max(most, step(1 / 60, 3 / 60))
    expect(most).toBeGreaterThan(5)
    expect(most).toBeLessThanOrEqual(ear.most)
    for (let i = 0; i < 60; i++) step(1 / 60, 3 / 60)
    let after = 0
    for (let i = 0; i < 12; i++) after = Math.max(after, step(1 / 60))
    expect(after).toBeGreaterThan(5)
    for (let i = 0; i < 180; i++) step(1 / 60)
    expect(step(1 / 60)).toBeLessThan(0.1)
    expect(scene.position.x).toBeGreaterThan(3)
  })

  it('forgets everything when one is put somewhere else', () => {
    const { step } = worn()
    step(1 / 60)
    for (let i = 0; i < 8; i++) step(1 / 60, 3 / 60)
    expect(step(1 / 60, 20)).toBeLessThan(1e-3)
    expect(step(1 / 60)).toBeLessThan(1e-3)
  })

  it('goes much the same at 30 and at 120 frames a second, and through a long pause', () => {
    const run = (fps: number) => {
      const { step } = worn()
      step(1 / fps)
      let bend = 0
      for (let i = 0; i < fps * 0.2; i++) bend = step(1 / fps, 3 / fps)
      return bend
    }
    expect(Math.abs(run(30) - run(120))).toBeLessThan(3)
    const { step } = worn()
    step(1 / 60)
    for (const dt of [5, 0, 0.3]) expect(step(dt, 0.4)).toBeLessThanOrEqual(ear.most)
  })

  it('does nothing when turned off', () => {
    const { step } = worn(0)
    step(1 / 60)
    for (let i = 0; i < 5; i++) expect(step(1 / 60, 3 / 60)).toBe(0)
  })
})

describe('in the wind', () => {
  afterEach(() => vi.unstubAllGlobals())
  type Wind = Pick<Blending, 'windX' | 'windZ' | 'windTime' | 'windWave'>
  /** A wind of this strength; without `depth` it blows evenly. */
  const blowing = (strength: number, depth = 0): Wind => ({
    windX: WIND_DIR[0] * strength,
    windZ: WIND_DIR[1] * strength,
    windTime: 0,
    windWave: gustWave(22, 5, depth),
  })
  /** An ear in a wind for some seconds: how far it is bent at each frame (degrees), and which way its end went. */
  function stand(wind: Wind | undefined, seconds: number, part = ear, walks = false) {
    const { scene } = figure()
    const [hung] = addSoftBones(scene, [part])
    const motion = new SoftMotion(scene, [hung!])
    const rest = hung!.object.quaternion.clone()
    const tip = () => hung!.object.localToWorld(hung!.tip.clone().applyQuaternion(rest.clone().invert()))
    scene.updateMatrixWorld(true)
    const from = tip()
    const bends: number[] = []
    for (let i = 0; i < seconds * 60; i++) {
      if (walks && i < 20) scene.position.x += 3 / 60
      if (wind) wind.windTime = i / 60
      motion.update(1 / 60, 1, 1, wind)
      bends.push((hung!.object.quaternion.angleTo(rest) * 180) / Math.PI)
    }
    scene.updateMatrixWorld(true)
    return { bends, last: bends.at(-1)!, went: tip().sub(from) }
  }

  it('of a light breeze an ear leans the way it blows, by two to eight degrees', () => {
    const { last, went } = stand(blowing(1), 3)
    expect(last).toBeGreaterThan(2)
    expect(last).toBeLessThan(8)
    went.y = 0
    expect(went.normalize().dot(new Vector3(WIND_DIR[0], 0, WIND_DIR[1]))).toBeGreaterThan(0.99)
  })

  it('an ear leans more in a gust than in a lull, and in no storm past its limit', () => {
    const { bends } = stand(blowing(1, 0.7), 20)
    const settled = bends.slice(60)
    expect(Math.max(...settled)).toBeGreaterThan(2 * Math.min(...settled))
    for (const most of [5, 12, 25]) for (const bend of stand(blowing(8, 1), 10, { ...ear, most }).bends) expect(bend).toBeLessThanOrEqual(most)
  })

  it('without any it moves as it did before there was wind', () => {
    // (measured before)
    const was = [0.31825707380700907, 1.2788470465010042, 0.2591850175377838, 0.015321975627357943]
    for (const wind of [undefined, blowing(0, 0.7)]) {
      const { bends } = stand(wind, 40 / 60, ear, true)
      was.forEach((bend, i) => expect(Math.abs(bends[i * 10 + 9]! - bend)).toBeLessThan(1e-6))
    }
  })

  it("everyone's ears lean by two to eight degrees, whatever they are made of", async () => {
    const actors = await cast(EVERYONE, true, 1, { ...blowing(1), idleRate: 0, breath: 0, glance: 0, sway: 0, lively: 0 })
    const models = new Map(PACKS.flatMap((pack) => modelsOf(pack).map((m) => [m.id, m] as const)))
    let ears = 0
    for (const { id, play, lib, bones, points } of actors) {
      const soft = bones.filter((b) => b.name.startsWith('soft') && b.parent?.name === 'spine005')
      const { windX, windZ } = lib.blending
      const turns = () => soft.map((b) => b.quaternion.clone())
      /** The middle of the skin an ear carries. */
      const middles = () =>
        soft.map((b) => {
          const own = points((name) => name === b.name)
          return own.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(Math.max(1, own.length))
        })
      Object.assign(lib.blending, { windX: 0, windZ: 0 })
      play(4)
      const [calm, stood] = [turns(), middles()]
      Object.assign(lib.blending, { windX, windZ })
      play(4)
      const bends = turns().map((q, i) => (q.angleTo(calm[i]!) * 180) / Math.PI)
      // (a person's ears are there for the sun alone, and are made not to move)
      if (!models.get(id)!.skinned!.soft?.some((p) => p.bone === 'spine005' && p.most > 0)) continue
      // (of a pair the one that points where the wind blows anyway hardly bends)
      expect(Math.max(...bends), id).toBeGreaterThan(2)
      expect(Math.max(...bends), id).toBeLessThan(8)
      // …and whichever does, does it with the wind
      middles().forEach((now, i) => {
        const went = now.sub(stood[i]!)
        if (bends[i]! > 1) expect(went.x * WIND_DIR[0] + went.z * WIND_DIR[1], `${id}, ear ${i}`).toBeGreaterThan(0)
      })
      ears += bends.length
    }
    expect(ears).toBeGreaterThan(20)
  }, 60_000)
})

it.each([false, true])('the magnifier on a cord before a cardigan swings whole, and leaves the cardigan behind it where it is (light: %s)', async (light) => {
  const [mira] = await cast(['museum:mira'], light)
  const { position, skinIndex, skinWeight } = mira!.skin.geometry.attributes
  const lens = mira!.skin.skeleton.bones.findIndex((b) => b.name.startsWith('soft') && b.parent?.name === 'spine003')
  const [ring, coat]: [number[], number[]] = [[], []]
  for (let i = 0; i < position!.count; i++) {
    const [x, y, z] = [position!.getX(i), position!.getY(i), position!.getZ(i)]
    if (Math.abs(x) > 0.07 || y < 0.6 || y > 0.8) continue
    let share = 0
    for (let c = 0; c < 4; c++) if (skinIndex!.getComponent(i, c) === lens) share += skinWeight!.getComponent(i, c)
    // (the ring leans forward: it is before this line, the cardigan behind it)
    ;(y > 0.72 && z > 0.366 - 0.45 * (y - 0.74) ? ring : coat).push(share)
  }
  expect(ring.length).toBeGreaterThan(20)
  expect(coat.length).toBeGreaterThan(5)
  expect(Math.min(...ring)).toBeGreaterThan(0.8)
  expect(Math.max(...coat)).toBeLessThan(0.1)
})
