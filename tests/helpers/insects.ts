/** Insects of the content on bones without a scene: walk them and see where their feet are drawn. */
import { readFileSync } from 'node:fs'
import JSON5 from 'json5'
import { Matrix4, Object3D, Vector3 } from 'three'
import { buildInsect, InsectSchema, insectBones, type InsectDef } from '../../src/engine/models/insect'
import type { RigDef } from '../../src/engine/models/defs'
import { InsectBody, type Trunk } from '../../src/shared/insectBody'
import { newInsectPose } from '../../src/shared/insectPose'
import type { Footing, Steps } from '../../src/shared/insectLegs'
import { Config } from '../../src/plugins/bugs/config'
import { bugGaitFor } from '../../src/plugins/bugs/behavior'

interface Raw {
  id: string
  palette: Record<string, string>
  insect?: unknown
}
const read = <T>(file: string): T => JSON5.parse(readFileSync(new URL(`../../content/${file}`, import.meta.url), 'utf8')) as T
const listed = <T>(got: T[] | { entries: T[] }): T[] => (Array.isArray(got) ? got : got.entries)
const MODELS = new Map(
  listed(read<Raw[] | { entries: Raw[] }>('collection/models.json5'))
    .filter((m) => m.insect)
    .map((m) => [m.id, m]),
)
const RIGS = new Map(listed(read<RigDef[] | { entries: RigDef[] }>('collection/rigs.json5')).map((r) => [r.id, r]))
interface Species {
  id: string
  kind: string
  gait?: Parameters<typeof bugGaitFor>[0]
  flap?: 'flutter' | 'buzz'
}
const SPECIES = new Map(
  ['collection', 'expeditions'].flatMap((d) => listed(read<Species[] | { entries: Species[] }>(`${d}/collection.species.json5`))).map((s) => [s.id, s]),
)
const full = (id: string) => (id.includes(':') ? id : `collection:${id}`)

export const INSECTS = [...MODELS.keys()]
export const insect = (id: string): InsectDef => InsectSchema.parse(MODELS.get(full(id))!.insect)
/** What its colours are called. */
export const colours = (id: string): string[] => Object.keys(MODELS.get(full(id))!.palette)
/** Those that have legs to walk on. */
export const walkers = () => INSECTS.filter((id) => insect(id).legs.some((l) => l.use !== 'hold'))

export const GROUND: Footing = { curve: 0, height: () => 0 }
export const HILLS: Footing = { curve: 0, height: (a, b) => 0.03 * Math.sin(a * 5) + 0.02 * Math.cos(b * 7) }
export const TRUNK: Footing = { curve: 1 / 0.3, height: () => 0 }

const cfg = Config.parse({})

export function standIn(id: string) {
  const def = insect(id)
  const rig = RIGS.get(full(id))
  const root = new Object3D()
  const inside = new Object3D()
  inside.scale.setScalar(rig?.scale ?? 1)
  root.add(inside)
  for (const b of insectBones(def)) {
    const o = new Object3D()
    o.name = b.name
    o.position.set(...b.at)
    inside.add(o)
  }
  for (const p of rig?.parts ?? []) if (p.name !== 'body') inside.add(Object.assign(new Object3D(), { name: p.name }))
  const body = new InsectBody(root as never, def, rig)
  const species = SPECIES.get(full(id))
  const flies = rig?.parts.some((p) => p.name === 'wingR' && !p.hidden) ?? false
  const gait = cfg.gaits[bugGaitFor(species?.gait, species?.flap ?? 'flutter', flies)]
  const steps: Steps = gait.steps
  const pose = newInsectPose()
  pose.size = cfg.scale / 48
  const dt = 1 / 60
  const toeOf = (i: number): Vector3 => {
    const l = body.feet.plan.legs[i]!
    const s = l.side > 0 ? 'R' : 'L'
    const bone = root.getObjectByName(l.stub ? `leg${s}${l.i}` : `foot${s}${l.i}`)!
    const from = l.stub ? l.hip : l.ankle
    root.updateMatrixWorld(true)
    return new Vector3(l.toe[0] - from[0], l.toe[1] - from[1], l.toe[2] - from[2]).applyMatrix4(bone.matrixWorld)
  }
  const go = (on: Footing, seconds: number, move: (t: number) => void, trunk: Trunk | null, least = 0) => {
    const { feet } = body
    const legs = feet.plan.legs.flatMap((l, i) => (l.use === 'hold' ? [] : [i]))
    const was = legs.map((i) => (body.show(pose, dt, on, steps, trunk), toeOf(i)))
    const stood = legs.map((i) => feet.step[i]! < 0)
    let [slip, short, count, jump, few, frames] = [0, 0, 0, 0, 0, 0]
    // (a foot is compared with where it was put down, not with the last frame alone: a slow creep is a slide too)
    const put = was.map((v) => v.clone())
    for (let t = 0; t < seconds; t += dt) {
      move(t)
      pose.t += dt
      body.show(pose, dt, on, steps, trunk)
      short = Math.max(short, body.short)
      let standing = 0
      legs.forEach((i, k) => {
        const at = toeOf(i)
        const now = feet.step[i]! < 0
        if (now) standing++
        if (now && stood[k]) slip = Math.max(slip, at.distanceTo(put[k]!))
        else put[k]!.copy(at)
        if (!now && stood[k]) count++
        jump = Math.max(jump, at.distanceTo(was[k]!))
        was[k]!.copy(at)
        stood[k] = now
      })
      frames++
      if (standing < least) few++
    }
    return { slip, short, steps: count, jump, few: few / frames }
  }
  return {
    root,
    def,
    rig,
    body,
    pose,
    /** Off along a winding way, slower and faster, with a stop on the way; `few`: the share of the time fewer than `least` feet are down. */
    walk: (on: Footing, seconds: number, least = 0) => {
      const top = cfg.crawlSpeed * (flies ? Math.min(1, gait.speed) : gait.speed * (gait.hop > 0 ? 0.25 : 1))
      return go(
        on,
        seconds,
        (t) => {
          const v = top * Math.max(0, Math.min(1, 0.7 + 0.8 * Math.sin(t * 0.9)))
          pose.heading += Math.sin(t * 0.7) * 1.3 * dt
          pose.a += Math.sin(pose.heading) * v * dt
          pose.b += Math.cos(pose.heading) * v * dt
        },
        on.curve ? { x: 0, z: 0 } : null,
        least,
      )
    },
    rest: (on: Footing, seconds: number, trunk: Trunk | null = on.curve ? { x: 0, z: 0 } : null) => go(on, seconds, () => {}, trunk),
    go: (on: Footing, seconds: number, move: () => void) => go(on, seconds, move, null),
    turn: (on: Footing, by: number, seconds: number) => go(on, seconds, () => void (pose.heading += (by / seconds) * dt), null),
    up: (): [number, number, number] => new Vector3(0, 1, 0).applyQuaternion(root.quaternion).toArray(),
    toes: () => body.feet.plan.legs.flatMap((l, i) => (l.use === 'hold' ? [] : [toeOf(i).toArray()])),
    /** The drawn body: how long it is, its lowest and highest point (blocks), skinned as the picture has it. */
    spread: () => {
      const geo = buildInsect(def, colours(id))
      root.updateMatrixWorld(true)
      const inverse = new Matrix4().copy(inside.matrixWorld).invert()
      const bones = geo.bones.map((b) => ({ m: new Matrix4().multiplyMatrices(inverse, root.getObjectByName(b.name)!.matrixWorld), at: new Vector3(...b.at) }))
      let [x0, x1, low, high] = [Infinity, -Infinity, Infinity, -Infinity]
      const v = new Vector3()
      const sum = new Vector3()
      for (let i = 0; i < geo.position.length / 3; i++) {
        sum.set(0, 0, 0)
        const per = geo.skinIndex.length / (geo.position.length / 3)
        for (let k = 0; k < per; k++) {
          const w = geo.skinWeight[i * per + k]!
          if (!w) continue
          const b = bones[geo.skinIndex[i * per + k]!]!
          v.fromArray(geo.position, i * 3)
            .sub(b.at)
            .applyMatrix4(b.m)
          sum.addScaledVector(v, w)
        }
        sum.applyMatrix4(inside.matrixWorld)
        const along = sum.x * Math.sin(pose.heading) + sum.z * Math.cos(pose.heading)
        x0 = Math.min(x0, along)
        x1 = Math.max(x1, along)
        low = Math.min(low, sum.y)
        high = Math.max(high, sum.y)
      }
      return { long: x1 - x0, low, high }
    },
  }
}
