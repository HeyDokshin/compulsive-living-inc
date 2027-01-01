/**
 * Hands that come to the head. A move turns everyone's arms by the same degrees, so a hand that lies on a boy's nape goes
 * into broad cheeks, and one of a short arm into any. The head of each body is measured as its file is read, and every
 * moment of a move that has a hand in it gets the arm turned on, no further than it takes, until the hand lies on the outside.
 */
import { Matrix4, Vector3, type Bone, type Object3D, type SkinnedMesh } from 'three'
import { skinOf } from './fist'
import { axesOf } from './meet'
import { within, type MoveKey, type Turn } from './motion'
import type { Standing } from './moves'
import { sides, softShare, type SoftPart } from './softParts'

/** A part of the body as its bone has it (the file's units): how far it reaches from its middle in every direction, `ROWS` from the top down by `ROUND` round. */
interface Shape {
  bone: Object3D
  middle: Vector3
  reach: Float32Array
}

export interface Headroom {
  head: Shape
  /** The hands that may come to the head, each as its own bone has it. */
  hands: Array<{ side: 'R' | 'L'; hand: Object3D; skin: Vector3[] }>
  /** Blocks per unit of the file. */
  scale: number
}

const ROWS = 12
const ROUND = 24
/** A face as wide as it is far off the middle is looked at in so many steps. */
const FINE = 6
const MOST_FINE = 24
/** A hand is measured by one corner in every so many blocks. */
const GRAIN = 0.035
/** A hand is kept so far off the skin (blocks). */
const OFF = 0.012
const RAD = Math.PI / 180
const point = new Vector3()
const ROUNDS = 30
/** Degrees: a nudge to see where it takes the hand, and the most a bone is turned on at a time. */
const NUDGE = 0.5
const STRIDE = 8
/** The bones that take the hand off the head, and how willingly: the wrist least. */
const ARM = [
  ['upper_arm', 1],
  ['forearm', 1],
  ['hand', 0.35],
] as const

/** `parts`: what is soft on it goes out of a hand's way by itself. */
export function headroomOf(scene: Object3D, head: Object3D, parts: readonly SoftPart[], scale: number): Headroom | null {
  const meshes: SkinnedMesh[] = []
  scene.traverse((o) => void ((o as SkinnedMesh).isSkinnedMesh && meshes.push(o as SkinnedMesh)))
  const soft = parts.filter((p) => p.bone === head.name).flatMap(sides)
  const inScene = new Matrix4().multiplyMatrices(scene.matrixWorld.clone().invert(), head.matrixWorld)
  const at = new Vector3()
  const own = (p: Vector3) => {
    at.copy(p).applyMatrix4(inScene)
    return !soft.some((s) => softShare(s, at.x, at.y, at.z) > 0.5)
  }
  const hands: Headroom['hands'] = []
  for (const side of ['R', 'L'] as const) {
    const hand = scene.getObjectByName(`hand${side}`)
    if (!hand) continue
    const skin = thinned(skinOf(meshes, hand, 1), GRAIN / scale)
    if (skin.length) hands.push({ side, hand, skin })
  }
  const shape = hands.length ? shapeOf(meshes, head, own) : null
  return shape && { head: shape, hands, scale }
}

/**
 * The room of a body under another's head: its own hands round that head. `place`: from where things are on the head's own
 * body to where they are on this one (bind poses); `large`: so many times as large there. The head bones of the two stand
 * alike, as on all of one skeleton.
 */
export function roomUnder(own: Headroom, other: Headroom, place: Matrix4, large: number): Headroom {
  const { bone, middle, reach } = other.head
  const over = new Matrix4().makeScale(large, large, large).multiply(own.head.bone.matrixWorld.clone().invert()).multiply(place).multiply(bone.matrixWorld)
  const size = over.getMaxScaleOnAxis()
  return { ...own, head: { bone: own.head.bone, middle: middle.clone().applyMatrix4(over), reach: reach.map((far) => far * size) } }
}

/** What of the skin `bone` holds and `own` lets pass, in its axes. */
function shapeOf(meshes: readonly SkinnedMesh[], bone: Object3D, own: (p: Vector3) => boolean): Shape | null {
  const skins = meshes.map((mesh) => cornersOf(mesh, bone, own))
  const middle = new Vector3()
  let count = 0
  for (const skin of skins) for (const p of skin.values()) (middle.add(p), count++)
  if (!count) return null
  middle.divideScalar(count)
  const reach = new Float32Array(ROWS * ROUND)
  meshes.forEach((mesh, i) => stretch(reach, mesh, skins[i]!, middle))
  return { bone, middle, reach }
}

function cornersOf(mesh: SkinnedMesh, bone: Object3D, own: (p: Vector3) => boolean): Map<number, Vector3> {
  const out = new Map<number, Vector3>()
  const { skeleton, geometry } = mesh
  const held = skeleton.bones.indexOf(bone as Bone)
  if (held < 0) return out
  const { position, skinIndex, skinWeight } = geometry.attributes
  const to = new Matrix4().multiplyMatrices(skeleton.boneInverses[held]!, mesh.bindMatrix)
  for (let i = 0; i < position!.count; i++) {
    let share = 0
    for (let c = 0; c < 4; c++) if (skinIndex!.getComponent(i, c) === held) share += skinWeight!.getComponent(i, c)
    if (share <= 0.5) continue
    const p = new Vector3().fromBufferAttribute(position!, i).applyMatrix4(to)
    if (own(p)) out.set(i, p)
  }
  return out
}

/** How far a shape reaches, by the faces between its corners: a light file has fewer corners than there are directions. */
function stretch(reach: Float32Array, { geometry }: SkinnedMesh, corners: ReadonlyMap<number, Vector3>, middle: Vector3): void {
  const { index } = geometry
  const p = new Vector3()
  const count = index?.count ?? geometry.attributes.position!.count
  const corner = (i: number) => corners.get(index ? index.getX(i) : i)
  for (let i = 0; i < count; i += 3) {
    const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
    if (!a || !b || !c) continue
    const wide = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a))
    const steps = Math.min(MOST_FINE, Math.ceil((wide / a.distanceTo(middle)) * FINE) || 1)
    for (let k = 0; k <= steps; k++)
      for (let l = 0; k + l <= steps; l++) {
        const [s, t] = [k / steps, l / steps]
        p.copy(a).multiplyScalar(1 - s - t).addScaledVector(b, s).addScaledVector(c, t).sub(middle) // prettier-ignore
        const [row, round, far] = turned(p)
        const at = Math.min(ROWS - 1, Math.floor(row)) * ROUND + (Math.floor(round) % ROUND)
        reach[at] = Math.max(reach[at]!, far)
      }
  }
}

/** One of the points in every box of this size. */
function thinned(points: readonly Vector3[], size: number): Vector3[] {
  const boxes = new Map<string, Vector3>()
  for (const p of points) boxes.set(`${Math.round(p.x / size)},${Math.round(p.y / size)},${Math.round(p.z / size)}`, p)
  return [...boxes.values()]
}

/** Where a direction is on a shape: rows from the top down, places round, and how far off the middle. */
function turned(v: Vector3): [row: number, round: number, far: number] {
  const far = v.length() || 1e-9
  return [(Math.acos(within(v.y / far, 1)) / Math.PI) * ROWS, (Math.atan2(v.z, v.x) / (Math.PI * 2) + 1) * ROUND, far]
}

/** How deep a point is in a shape (its bone's axes; under 0: outside). */
function deep({ middle, reach }: Shape, p: Vector3): number {
  const [row, round, far] = turned(p.clone().sub(middle))
  // (between the middles of the places)
  const [r, a] = [row - 0.5, round - 0.5 + ROUND]
  const [r0, a0] = [Math.floor(r), Math.floor(a)]
  const get = (dr: number, da: number) => reach[Math.min(ROWS - 1, Math.max(0, r0 + dr)) * ROUND + ((a0 + da) % ROUND)]!
  const [dr, da] = [r - r0, a - a0]
  return (get(0, 0) * (1 - da) + get(0, 1) * da) * (1 - dr) + (get(1, 0) * (1 - da) + get(1, 1) * da) * dr - far
}

/** The moment `key` with its hands off the head: itself, if none is in it. */
export function offHead(pose: Standing, key: MoveKey, room: Headroom, pair = false): MoveKey {
  let bones = key.bones
  for (const { side, hand, skin } of room.hands) if (key.bones[`upper_arm${side}`]) bones = armOff(pose, bones, room, side, hand, skin, pair)
  return bones === key.bones ? key : { ...key, bones }
}

/** The bones of the arms at `key`, by how far they are turned on from `was`. */
const turnedOn = (key: MoveKey, was: MoveKey, side: 'R' | 'L') =>
  ARM.map(([name]) => {
    const [now, from] = [key, was].map((k) => k.bones[`${name}${side}`] ?? [0, 0, 0]) as [Turn, Turn]
    return [`${name}${side}`, [now[0] - from[0], now[1] - from[1], now[2] - from[2]]] as const
  })

/** A hand that goes to and fro beside the head (`whole`) does so further out, as far as its deepest moment needs: it would come to a stand on a wide head. */
export function wholeOff(pose: Standing, keys: readonly MoveKey[], room: Headroom): readonly MoveKey[] {
  let out = keys
  for (const { side } of room.hands) {
    let most = 0
    let by: ReturnType<typeof turnedOn> = []
    for (const key of keys) {
      const on = turnedOn(offHead(pose, key, room), key, side)
      const far = Math.hypot(...on.flatMap(([, turn]) => turn))
      if (far > most) [most, by] = [far, on]
    }
    if (most > 0)
      out = out.map((k) =>
        k.bones[`upper_arm${side}`] ? { ...k, bones: by.reduce((bones, [bone, turn]) => ({ ...bones, [bone]: added(bones[bone], turn) }), k.bones) } : k,
      )
  }
  return out
}

/** Which of the corners is deepest in a shape, and how deep. */
function deepest(shape: Shape, skin: readonly Vector3[], toShape: Matrix4): { corner: Vector3; most: number } {
  let [corner, most] = [skin[0]!, -Infinity]
  for (const one of skin) {
    const d = deep(shape, point.copy(one).applyMatrix4(toShape))
    if (d > most) [corner, most] = [one, d]
  }
  return { corner, most }
}

function armOff(
  pose: Standing,
  from: Record<string, Turn>,
  { head, scale }: Headroom,
  side: 'R' | 'L',
  hand: Object3D,
  skin: readonly Vector3[],
  pair: boolean,
): Record<string, Turn> {
  const headAt = axesOf(head.bone, pose, from)
  const toHead = headAt.clone().invert()
  let bones = from
  let out: Vector3 | null = null
  for (let round = 0; round < ROUNDS; round++) {
    const at = axesOf(hand, pose, bones)
    const { corner, most } = deepest(head, skin, at.clone().premultiply(toHead))
    const far = most + OFF / scale
    if (far <= 0) break
    if (!out) {
      // straight away from the middle of the head, over it or round it, all the way the same: down under the chin it would go into the neck
      out = skin.reduce((sum, p) => sum.add(point.copy(p).applyMatrix4(at)), new Vector3()).divideScalar(skin.length)
      out.sub(point.copy(head.middle).applyMatrix4(headAt))
      out.setY(Math.max(0, out.y)).normalize()
      // (each to its own side they would part)
      if (pair) out.set(0, 0, 1)
    }
    bones = turnedOut(pose, bones, side, hand, corner, out, far, pair)
  }
  return bones
}

/** The arm turned on, as little as it takes, until a corner of its hand is `far` further along `out` (the character's axes); `straight`: and no further to a side. */
function turnedOut(
  pose: Standing,
  bones: Record<string, Turn>,
  side: 'R' | 'L',
  hand: Object3D,
  corner: Vector3,
  out: Vector3,
  far: number,
  straight: boolean,
): Record<string, Turn> {
  const place = (now: Record<string, Turn>) => corner.clone().applyMatrix4(axesOf(hand, pose, now))
  const here = place(bones)
  // how far each turn takes it that way, and to the side (a radian)
  const ways: Array<{ bone: string; axis: number; way: number; aside: number; willing: number }> = []
  for (const [name, willing] of ARM)
    for (const axis of [0, 1, 2]) {
      const bone = `${name}${side}`
      const by = place({ ...bones, [bone]: nudged(bones[bone], axis, NUDGE) })
        .sub(here)
        .divideScalar(NUDGE * RAD)
      ways.push({ bone, axis, way: by.dot(out), aside: by.x, willing })
    }
  const sum = (of: (w: (typeof ways)[number]) => number) => ways.reduce((all, w) => all + of(w) * w.willing, 0)
  if (straight) {
    const share = sum((w) => w.way * w.aside) / (sum((w) => w.aside ** 2) || 1)
    for (const w of ways) w.way -= share * w.aside
  }
  const all = sum((w) => w.way ** 2)
  if (all < 1e-6) return bones
  const next = { ...bones }
  for (const { bone, axis, way, willing } of ways) next[bone] = nudged(next[bone], axis, within((way * willing * far) / all / RAD, STRIDE))
  return next
}

const added = (turn: Turn = [0, 0, 0], by: readonly number[]): Turn => [turn[0] + by[0]!, turn[1] + by[1]!, turn[2] + by[2]!]
const nudged = (turn: Turn | undefined, axis: number, by: number): Turn =>
  added(
    turn,
    [0, 1, 2].map((i) => (i === axis ? by : 0)),
  )
