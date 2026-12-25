/** The game's own skinned characters without a picture: their files read from disk, the textures left out. */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import JSON5 from 'json5'
import { Quaternion, Vector3, type Bone, type Object3D } from 'three'
import { ModelDefSchema, type ModelDef } from '../../../src/engine/models/defs'
import type { FootGround } from '../../../src/engine/models/footPlacement'
import { SkinnedLibrary } from '../../../src/engine/models/SkinnedLibrary'
import type { Blending, SkinnedAnim } from '../../../src/engine/models/skinnedTypes'
import { createSceneUniforms } from '../../../src/engine/render/SceneUniforms'

const FILES = ['player', 'villagers', 'shop', 'onboarding']

/** A .glb with its pictures taken out: node has nothing to read them with, and the motion needs none. */
function bare(path: string): ArrayBuffer {
  const file = readFileSync(path)
  const length = file.readUInt32LE(12)
  const json = JSON.parse(file.subarray(20, 20 + length).toString('utf8')) as Record<string, unknown> & { materials?: unknown[] }
  json.materials = (json.materials ?? []).map(() => ({}))
  for (const k of ['textures', 'images', 'samplers']) delete json[k]
  let text = JSON.stringify(json)
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4)
  const head = Buffer.from(text, 'utf8')
  const rest = file.subarray(20 + length)
  const out = new ArrayBuffer(20 + head.length + rest.length)
  const bytes = Buffer.from(out)
  file.copy(bytes, 0, 0, 20)
  bytes.writeUInt32LE(out.byteLength, 8)
  bytes.writeUInt32LE(head.length, 12)
  head.copy(bytes, 20)
  rest.copy(bytes, 20 + head.length)
  return out
}

export interface Actor {
  view: Object3D
  anim: SkinnedAnim
  bones: Bone[]
  bone(name: string): Object3D
}

/** Everyone there is, by the same definitions the game reads. */
export function cast(blending: Partial<Blending> = {}) {
  const root = resolve(import.meta.dirname, '../../..')
  const defs = new Map<string, ModelDef>()
  for (const pack of FILES)
    for (const raw of JSON5.parse(readFileSync(resolve(root, `content/${pack}/models.json5`), 'utf8')) as Array<{ id: string }>)
      if ('skinned' in raw) defs.set(raw.id, ModelDefSchema.parse({ ...raw, url: raw.id.replace(':', '/models/') }))
  const models = {
    get: (id: string) => defs.get(id) ?? { url: id.replace(':', '/models/') },
  }
  const lib = new SkinnedLibrary(createSceneUniforms(), models as never)
  Object.assign(lib.blending, blending)
  const real = globalThis.fetch
  const fetched = (url: string) => Promise.resolve({ arrayBuffer: () => Promise.resolve(bare(resolve(root, `content/${url}.glb`))) })
  return {
    lib,
    ids: [...defs.keys()],
    async actor(id: string): Promise<Actor> {
      globalThis.fetch = fetched as never
      try {
        const view = lib.create(id)
        for (let i = 0; i < 2000 && !view.children.length; i++) await new Promise((done) => setTimeout(done, 1))
        if (!view.children.length) throw new Error(`${id} did not load`)
        const bones: Bone[] = []
        view.traverse((o) => void ((o as Bone).isBone && bones.push(o as Bone)))
        return { view, anim: view.userData.skinned as SkinnedAnim, bones, bone: (name) => view.getObjectByName(name)! }
      } finally {
        globalThis.fetch = real
      }
    },
  }
}

export interface Worst {
  bone: string
  value: number
  at: number
}
export interface Motion {
  /** The furthest a bone turned in a frame (radians), and the greatest change of its turning speed (radians/s in one frame). */
  step: Worst
  jolt: Worst
  /** How far a planted sole crept (blocks, all its creeping over one stance added up). */
  slip: number
  jolts: Map<string, Worst>
}

const at = new Vector3()

/** Play `seconds` in frames of `dt`; `each` moves the view and tells the character what to do. */
export function play(a: Actor, seconds: number, dt: number, each: (time: number, dt: number) => void, ground?: FootGround): Motion {
  const was = a.bones.map((b) => b.quaternion.clone())
  const speed = a.bones.map(() => new Vector3())
  const turn = new Quaternion()
  const now = new Vector3()
  const jolts = new Map<string, Worst>()
  const step: Worst = { bone: '', value: 0, at: 0 }
  const feet = ['toeL', 'toeR'].map((n) => ({ bone: a.bone(n), last: new Vector3(), far: 0, stood: false }))
  let slip = 0
  const frames = Math.round(seconds / dt)
  for (let i = 0; i < frames; i++) {
    const time = i * dt
    each(time, dt)
    a.anim.update(dt, ground)
    a.view.updateMatrixWorld(true)
    for (const [k, b] of a.bones.entries()) {
      turn.copy(was[k]!).invert().multiply(b.quaternion)
      if (turn.w < 0) turn.set(-turn.x, -turn.y, -turn.z, -turn.w)
      const sin = Math.hypot(turn.x, turn.y, turn.z)
      const angle = 2 * Math.atan2(sin, turn.w)
      now.set(turn.x, turn.y, turn.z).multiplyScalar(sin > 1e-9 ? angle / sin / dt : 0)
      if (angle > step.value && i > 0) Object.assign(step, { bone: b.name, value: angle, at: time })
      if (i > 1) {
        const jolt = now.distanceTo(speed[k]!)
        const worst = jolts.get(b.name)
        if (!worst || jolt > worst.value) jolts.set(b.name, { bone: b.name, value: jolt, at: time })
      }
      speed[k]!.copy(now)
      was[k]!.copy(b.quaternion)
    }
    for (const [k, f] of feet.entries()) {
      f.bone.getWorldPosition(at)
      const leg = (a.anim as unknown as { feet: { legs: Array<{ planted: boolean; weight: number }> } | null }).feet?.legs[k]
      const stands = !!ground && !!leg?.planted && leg.weight >= 0.5
      if (stands && f.stood) slip = Math.max(slip, (f.far += Math.hypot(at.x - f.last.x, at.z - f.last.z)))
      else f.far = 0
      f.stood = stands
      f.last.copy(at)
    }
  }
  let jolt: Worst = { bone: '', value: 0, at: 0 }
  for (const w of jolts.values()) if (w.value > jolt.value) jolt = w
  return { step, jolt, slip, jolts }
}
