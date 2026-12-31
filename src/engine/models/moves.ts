import { AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, Vector3, VectorKeyframeTrack, type Bone, type Object3D } from 'three'
import { offHead, wholeOff, type Headroom } from './headroom'
import { meetPalms, type Palms } from './meet'
import { crouchAt, turnAt, type MoveKey, type Turn } from './motion'
import { offTrunk, type Trunkroom } from './trunkroom'

export interface MoveDef {
  seconds: number
  whole?: boolean
  pair?: boolean
  keys: MoveKey[]
}

const FPS = 30
const RAD = Math.PI / 180
const LEG = /^(thigh|shin|foot)([LR])$/
/** What a degree of crouching turns each part of a leg by: the foot ends up flat, straight below. */
const BEND: Record<string, number> = { thigh: -1, shin: 2, foot: -1 }

export interface Standing {
  bones: Bone[]
  /** Each bone's own turn when standing (by name). */
  stand: Map<string, Quaternion>
  /** Where something points when standing, in the character's axes (a new quaternion). */
  worldOf(o: Object3D | null): Quaternion
}

/** How a character's bones are as the idle clip starts. */
export function standing(scene: Object3D, idle: AnimationClip | undefined): Standing {
  const stand = new Map<string, Quaternion>()
  const bones: Bone[] = []
  scene.traverse((o) => {
    if ((o as Bone).isBone) bones.push(o as Bone)
  })
  for (const b of bones) {
    const track = idle?.tracks.find((t) => t.name === `${b.name}.quaternion`)
    stand.set(b.name, track ? new Quaternion().fromArray(track.values) : b.quaternion.clone())
  }
  const pointing = new Map<Object3D, Quaternion>()
  const worldOf = (o: Object3D | null): Quaternion => {
    if (!o) return new Quaternion()
    let q = pointing.get(o)
    if (!q) {
      q = worldOf(o.parent).multiply(stand.get(o.name) ?? o.quaternion)
      pointing.set(o, q)
    }
    return q.clone()
  }
  return { bones, stand, worldOf }
}

/** Turns of some bones (degrees, about the character's axes) laid over whatever they are doing. */
export interface Overlay {
  bone: string
  /** Multiplied after the bone's own turn. */
  turn: Quaternion
}

/** The turns `bones` (degrees about the character's axes) as overlays of the bones' own. */
export function overlays(scene: Object3D, pose: Standing, bones: Record<string, readonly [number, number, number]>): Overlay[] {
  const out: Overlay[] = []
  for (const [bone, [x, y, z]] of Object.entries(bones)) {
    const o = scene.getObjectByName(bone)
    if (!o) continue
    const own = pose.worldOf(o)
    const turn = own
      .clone()
      .invert()
      .multiply(new Quaternion().setFromEuler(new Euler(x * RAD, y * RAD, z * RAD)))
      .multiply(own)
    out.push({ bone, turn })
  }
  return out
}

/** Whether a move has an arm in it, and so a hand that may come to the head. */
export const movesArm = ({ keys }: MoveDef): boolean => keys.some((k) => k.bones.upper_armR || k.bones.upper_armL)

/** What of a body a move is fitted to. */
export interface Fits {
  /** Where the palms are: hands that clap meet. */
  palms?: Palms | null
  /** How far the head reaches: no hand goes into it. */
  room?: Headroom | null
  /** How far the body reaches forward: no hand is sunk in it. */
  trunk?: Trunkroom | null
  /** How it stands, if that was asked before. */
  pose?: Standing
}

/**
 * A clip of a hand-made move (`skinned.moves`) for one skeleton. Its bones turn from how they are in the
 * idle clip, about the character's own axes (x to its left, y up, z forward), so one description fits
 * every character whatever its bones' rest pose. `body`: what it has the move fitted to, so far as it could be measured.
 */
export function buildMove(name: string, made: MoveDef, scene: Object3D, root: Bone, idle: AnimationClip | undefined, body: Fits = {}): AnimationClip {
  const { palms, room, trunk, pose = standing(scene, idle) } = body
  const { bones, stand, worldOf } = pose
  const keys = made.whole && room ? wholeOff(pose, made.keys, room) : made.keys
  const def = { ...made, keys: keys.map((k) => (k.meet && palms ? meetPalms(scene, pose, k, palms) : room ? offHead(pose, k, room, made.pair) : k)) }
  let hips = root.position.clone()
  const hipTrack = idle?.tracks.find((t) => t.name === `${root.name}.position`)
  if (hipTrack) hips = new Vector3().fromArray(hipTrack.values)

  const frames = Math.max(2, Math.round(def.seconds * FPS) + 1)
  const times = new Float32Array(frames)
  for (let i = 0; i < frames; i++) times[i] = (i / (frames - 1)) * def.seconds
  const crouches = def.keys.some((k) => k.crouch !== 0)
  const turned = [...new Set(def.keys.flatMap((k) => Object.keys(k.bones)))]
  const turnsAt = (frame: number) => Object.fromEntries(turned.map((bone) => [bone, turnAt(def.keys, bone, frame / (frames - 1))])) as Record<string, Turn>
  const meet = made.keys.some((k) => k.meet)
  const together = meet || made.pair ? { until: made.keys.at(-1)!.at, meet } : null
  const off = trunk ? offTrunk(pose, trunk, frames, turnsAt, together) : []
  const euler = new Euler()
  const turn = new Quaternion()
  const tracks = []
  for (const b of bones) {
    const leg = crouches ? LEG.exec(b.name) : null
    const moved = def.keys.some((k) => k.bones[b.name])
    const still = stand.get(b.name)!
    if (!leg && !moved) {
      // every bone has its track: over a walk or a run the rest of the body comes to a stand, too
      tracks.push(new QuaternionKeyframeTrack(`${b.name}.quaternion`, [0], still.toArray()))
      continue
    }
    const own = worldOf(b)
    const toParent = worldOf(b.parent).invert()
    const values = new Float32Array(frames * 4)
    for (let i = 0; i < frames; i++) {
      const at = i / (frames - 1)
      const [x, y, z] = off[i]?.[b.name] ?? turnAt(def.keys, b.name, at)
      const bend = leg ? crouchAt(def.keys, at) * BEND[leg[1]!]! : 0
      turn.setFromEuler(euler.set((x + bend) * RAD, y * RAD, z * RAD))
      turn
        .premultiply(toParent)
        .multiply(own)
        .toArray(values, i * 4)
    }
    tracks.push(new QuaternionKeyframeTrack(`${b.name}.quaternion`, times, values))
  }
  // bent knees lower the hips by as much as the legs got shorter
  const reach = ['shinL', 'footL'].reduce((sum, n) => sum + (scene.getObjectByName(n)?.position.length() ?? 0), 0)
  const down = new Float32Array(frames * 3)
  for (let i = 0; i < frames; i++) {
    const drop = reach * (1 - Math.cos(crouchAt(def.keys, i / (frames - 1)) * RAD))
    down[i * 3] = hips.x
    down[i * 3 + 1] = hips.y - drop
    down[i * 3 + 2] = hips.z
  }
  tracks.push(new VectorKeyframeTrack(`${root.name}.position`, times, down))
  return new AnimationClip(name, def.seconds, tracks)
}
