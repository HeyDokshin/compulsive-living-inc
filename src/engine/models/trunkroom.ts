/**
 * Hands that come to the chest. A move turns everyone's arms by the same degrees, so hands that clap before a boy's chest are
 * sunk in a round one or in a thick coat, and go through it on their way down. The front of each body is measured as its file
 * is read, and wherever a move has a hand in it the arm is turned on until the hand is before it. Hands that are together go
 * straight forward, no further than they must, and level with each other. All of it goes into the clip: a frame costs nothing more.
 */
import { Euler, Matrix3, Matrix4, Quaternion, Vector3, type Object3D, type SkinnedMesh } from 'three'
import type { Headroom } from './headroom'
import { axesOf } from './meet'
import { smooth, within, type Turn } from './motion'
import type { Standing } from './moves'
import { sides, softShare, type SoftPart } from './softParts'

export interface Trunkroom {
  chest: Object3D
  /** From the character's axes to the chest's as one stands: the front is measured so, and goes with the chest. */
  stands: Matrix4
  /** How far forward the body is, and how far back, by places of `CELL` across (from `left`) and up (from `low`); the file's units. */
  front: Float32Array
  back: Float32Array
  wide: number
  high: number
  left: number
  low: number
  cell: number
  hands: Headroom['hands']
  /** Blocks per unit of the file. */
  scale: number
}

/** Of a move in which the hands do something together: until when (0…1), and whether they meet, as high and as far forward as each other. */
export interface Together {
  until: number
  meet: boolean
}

type Turns = Record<string, Turn>

const CHEST = 'spine003'
/** The bones that carry the body itself, its coat and what is hung on it. */
const TRUNK = /^spine(00[123])?$/
/** A place on the front is so wide (blocks). */
const CELL = 0.02
/** A hand is kept so far before the body (blocks): one breathes, and a sleeve has its folds. */
const OFF = 0.02
/** Hands that are together may brush the body by this much (blocks): arms are short, and the further out, the further from each other the palms come. */
const BRUSH = 0.04
/** … and are off it so soon after their last moment together (a share of the move): the arms go home through where the body is. */
const GOING = 0.06
/** An arm this far from how it hangs (degrees) is in the move: a hanging one is held off the body by other means (`skinned.arms`). */
const RAISED = [15, 35] as const
/** Hands nearer to each other than this (blocks, from middle to middle) are together, and go straight forward; those further apart than the other round the sides too. */
const APART = [0.2, 0.45] as const
/** How high a hand is counts for less than that it is out of the body and by the other one: a short arm reaches further up or down. */
const HEIGHT = 0.35
const ROUNDS = 7
const STEPS = 5
const RAD = Math.PI / 180
/** Degrees: a nudge to see where it takes the hand, and the most a bone is turned on at a time. */
const NUDGE = 0.5
const STRIDE = 12
/** Keeps an arm that is out straight from flailing (shares of its length, squared). */
const DAMP = 0.004
const ARM = ['upper_arm', 'forearm'] as const
/** A move is looked at this often (frames), and what the arms are turned on by goes evenly between. */
const EVERY = 2

/** The most a hand is bent to the other one (degrees). */
const MOST_BENT = 40
const SIDE = new Vector3(1, 0, 0)
const p = new Vector3()
const way = new Vector3()

/** The front of a body as it stands (`pose`). `parts`: what is soft on it goes out of a hand's way by itself. */
export function trunkroomOf(scene: Object3D, pose: Standing, { hands, scale }: Headroom, parts: readonly SoftPart[]): Trunkroom | null {
  const chest = scene.getObjectByName(CHEST)
  if (!chest) return null
  const soft = parts.filter((s) => TRUNK.test(s.bone)).flatMap(sides)
  const faces: Vector3[][] = []
  scene.traverse((o) => {
    if ((o as SkinnedMesh).isSkinnedMesh) facesOf(o as SkinnedMesh, pose, soft, faces)
  })
  if (!faces.length) return null
  const cell = CELL / scale
  let [left, right, low, top] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of faces.flat()) [left, right, low, top] = [Math.min(left, x), Math.max(right, x), Math.min(low, y), Math.max(top, y)]
  const [wide, high] = [Math.floor((right - left) / cell) + 1, Math.floor((top - low) / cell) + 1]
  const front = new Float32Array(wide * high).fill(-Infinity)
  const back = new Float32Array(wide * high).fill(Infinity)
  for (const [a, b, c] of faces as Array<[Vector3, Vector3, Vector3]>) {
    const steps = Math.ceil((Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / cell) * 1.5) || 1
    for (let k = 0; k <= steps; k++)
      for (let l = 0; k + l <= steps; l++) {
        const [s, t] = [k / steps, l / steps]
        p.copy(a).multiplyScalar(1 - s - t).addScaledVector(b, s).addScaledVector(c, t) // prettier-ignore
        const at = Math.floor((p.y - low) / cell) * wide + Math.floor((p.x - left) / cell)
        front[at] = Math.max(front[at]!, p.z)
        back[at] = Math.min(back[at]!, p.z)
      }
  }
  return { chest, stands: axesOf(chest, pose, {}), front, back, wide, high, left, low, cell, hands, scale }
}

/** The faces of a skin that the trunk holds, where they are as one stands. */
function facesOf(mesh: SkinnedMesh, pose: Standing, soft: ReturnType<typeof sides>, out: Vector3[][]): void {
  const { skeleton, geometry, bindMatrix, matrixWorld } = mesh
  const { position, skinIndex, skinWeight } = geometry.attributes
  const to = skeleton.bones.map((b, i) => axesOf(b, pose, {}).multiply(skeleton.boneInverses[i]!).multiply(bindMatrix))
  const held = skeleton.bones.map((b) => TRUNK.test(b.name))
  const corners = Array.from({ length: position!.count }, (_, i) => {
    let share = 0
    for (let c = 0; c < 4; c++) if (held[skinIndex!.getComponent(i, c)]) share += skinWeight!.getComponent(i, c)
    if (share <= 0.5) return null
    p.fromBufferAttribute(position!, i).applyMatrix4(matrixWorld)
    if (soft.some((s) => softShare(s, p.x, p.y, p.z) > 0.5)) return null
    const at = new Vector3()
    for (let c = 0; c < 4; c++) {
      const own = skinWeight!.getComponent(i, c)
      if (own > 0) at.addScaledVector(p.fromBufferAttribute(position!, i).applyMatrix4(to[skinIndex!.getComponent(i, c)]!), own)
    }
    return at
  })
  const { index } = geometry
  for (let i = 0; i < (index?.count ?? position!.count); i += 3) {
    const face = [0, 1, 2].map((k) => corners[index ? index.getX(i + k) : i + k]!)
    if (face.every((v) => v)) out.push(face)
  }
}

/** The way a point is to go to be off the body, by the front of it or round its side, whichever is nearer (the character's axes, standing); 0: it is not in it. */
function wayOut(room: Trunkroom, { x, y, z }: Vector3, off: number, out: Vector3): Vector3 {
  const { front, back, wide, high, left, low, cell } = room
  out.set(0, 0, 0)
  const [column, row] = [Math.floor((x - left) / cell), Math.floor((y - low) / cell)]
  if (column < 0 || column >= wide || row < 0 || row >= high) return out
  const at = row * wide + column
  const ahead = front[at]! + off - z
  // (nearer to the back it is behind the body, not sunk in its front)
  if (!(ahead > 0) || z < (front[at]! + back[at]!) / 2) return out
  let [from, to] = [column, column]
  while (from > 0 && front[row * wide + from - 1]! > -Infinity) from--
  while (to < wide - 1 && front[row * wide + to + 1]! > -Infinity) to++
  // (one that may brush the body and is no further than that inside its side is out there)
  const [toLeft, toRight] = [Math.max(0, x - left - from * cell + off), Math.max(0, left + (to + 1) * cell - x + off)]
  const aside = Math.min(toLeft, toRight)
  // straight to the line from the one way out to the other: the body is round
  const by = (ahead * aside) / (ahead ** 2 + aside ** 2)
  return out.set(by * ahead * (toLeft < toRight ? -1 : 1), 0, by * aside)
}

/**
 * What the arms are turned by at each of a move's `frames`, with no hand in the body; null where the move is as it was made.
 * `at`: what it turns the bones by then.
 */
export function offTrunk(pose: Standing, room: Trunkroom, frames: number, at: (frame: number) => Turns, together: Together | null): Array<Turns | null> {
  const last = frames - 1
  const seen: Array<{ frame: number; on: Turns } | null> = []
  for (let frame = 0; ; frame = Math.min(last, frame + EVERY)) {
    seen.push(turnedOn(pose, room, at(frame), together, frame, last))
    if (frame === last) break
  }
  return Array.from({ length: frames }, (_, frame) => {
    const k = frame / EVERY
    const [a, b] = [seen[Math.floor(k)], seen[Math.min(seen.length - 1, Math.ceil(k))]]
    if (!a && !b) return null
    const share = frame === last ? 1 : k - Math.floor(k)
    const out = { ...at(frame) }
    for (const bone of new Set([...Object.keys(a?.on ?? {}), ...Object.keys(b?.on ?? {})])) {
      const [from, to] = [a?.on[bone] ?? STILL, b?.on[bone] ?? STILL]
      if (bone.startsWith('hand')) {
        // (a wrist turns far at once: from angle to angle it would go the long way round)
        const [first, next] = [Math.floor(k) * EVERY, Math.min(last, Math.ceil(k) * EVERY)]
        out[bone] = between(added(at(first)[bone], from), added(at(next)[bone], to), share)
        continue
      }
      out[bone] = added(
        out[bone],
        turnOf((i) => from[i] + (to[i] - from[i]) * share),
      )
    }
    return out
  })
}

const STILL: Turn = [0, 0, 0]
const turnOf = (of: (axis: 0 | 1 | 2) => number): Turn => [of(0), of(1), of(2)]
const quaternionOf = (turn: Turn) => new Quaternion().setFromEuler(new Euler(turn[0] * RAD, turn[1] * RAD, turn[2] * RAD))
const turnBy = (q: Quaternion): Turn => {
  const e = new Euler().setFromQuaternion(q)
  return [e.x / RAD, e.y / RAD, e.z / RAD]
}
/** The turn that is `share` of the way from one to another, the short way. */
const between = (one: Turn, other: Turn, share: number): Turn => turnBy(quaternionOf(one).slerp(quaternionOf(other), share))
const added = (turn: Turn = STILL, by: Turn): Turn => [turn[0] + by[0], turn[1] + by[1], turn[2] + by[2]]

/** By how much more the arms are turned at one moment (`bones`) for the hands to be out of the body; null: they are. */
function turnedOn(pose: Standing, room: Trunkroom, bones: Turns, together: Together | null, frame: number, last: number): { frame: number; on: Turns } | null {
  const arms = room.hands
    .map(({ side, hand, skin }) => {
      const turn = bones[`upper_arm${side}`]
      const raised = turn ? smooth((Math.hypot(...turn) - RAISED[0]) / (RAISED[1] - RAISED[0])) : 0
      return { side, hand, skin, raised, middle: skin.reduce((sum, v) => sum.add(v), new Vector3()).divideScalar(skin.length) }
    })
    .filter((a) => a.raised > 0)
  if (!arms.length) return null
  // from the character's axes now to those the front was measured in
  const back = axesOf(room.chest, pose, bones).invert().premultiply(room.stands)
  const turn = new Matrix4().extractRotation(back.clone().invert())
  const near = together ? 1 - smooth((frame / last - together.until) / GOING) : 0
  const off = (OFF - (OFF + BRUSH) * near) / room.scale
  let now = bones
  let best = { turns: bones, deep: Infinity }
  for (let round = 0; round <= ROUNDS; round++) {
    const far = arms.map(({ hand, skin, raised }) => {
      const to = axesOf(hand, pose, now).premultiply(back)
      const most = new Vector3()
      for (const corner of skin) if (wayOut(room, p.copy(corner).applyMatrix4(to), off, way).lengthSq() > most.lengthSq()) most.copy(way)
      return most.multiplyScalar(raised)
    })
    if (together) {
      const z = Math.max(...far.map((v) => v.z))
      const [one, other] = arms.map((arm) => middleAt(pose, now, arm).x) as [number, number?]
      const parted = other === undefined ? 1 : smooth((Math.abs(one - other) * room.scale - APART[0]) / (APART[1] - APART[0]))
      // (going home each may go round its own side)
      for (const v of far) v.set(v.x * Math.max(parted, 1 - near), 0, z)
    }
    const deep = Math.max(...far.map((v) => v.length()))
    // (an arm too short to get its hand out would wind itself up looking for a way)
    if (deep >= best.deep) break
    best = { turns: now, deep }
    if (deep < (OFF / room.scale) * 0.25) break
    arms.forEach(({ side, hand, middle }, i) => {
      if (far[i]!.lengthSq() > 0) now = movedBy(pose, now, side, hand, middle, far[i]!.applyMatrix4(turn), HEIGHT, together ? near : 1)
    })
    if (together?.meet && near > 0) now = level(pose, now, arms, near)
  }
  if (best.turns === bones) return null
  const on: Turns = {}
  for (const { side } of arms)
    for (const name of [...ARM, 'hand']) {
      const [is, was] = [best.turns, bones].map((of) => of[`${name}${side}`] ?? STILL) as [Turn, Turn]
      on[`${name}${side}`] = [is[0] - was[0], is[1] - was[1], is[2] - was[2]]
    }
  return { frame, on }
}

/** Hands that meet, as high and as far forward as each other (`share` of the way to it): one arm gives way more than the other. */
function level(pose: Standing, now: Turns, arms: ReadonlyArray<{ side: 'R' | 'L'; hand: Object3D; middle: Vector3 }>, share: number): Turns {
  const [one, other] = arms
  if (!one || !other) return now
  const by = middleAt(pose, now, other)
    .sub(middleAt(pose, now, one))
    .setX(0)
    .multiplyScalar(share / 2)
  const out = movedBy(pose, now, one.side, one.hand, one.middle, by, 1, share)
  return movedBy(pose, out, other.side, other.hand, other.middle, by.negate(), 1, share)
}

/** Where the middle of a hand is (the character's axes). */
const middleAt = (pose: Standing, bones: Turns, { hand, middle }: { hand: Object3D; middle: Vector3 }) => middle.clone().applyMatrix4(axesOf(hand, pose, bones))

/** The arm turned on, as little as it takes, until its hand has moved `by` (the character's axes), pointing as it did: palms that are together stay so. `middle`: of the hand; `height`: how much it counts how high it is. */
function movedBy(pose: Standing, from: Turns, side: 'R' | 'L', hand: Object3D, middle: Vector3, by: Vector3, height: number, bends: number): Turns {
  const counts = new Vector3(1, height, 1)
  const place = (bones: Turns) => middleAt(pose, bones, { hand, middle }).multiply(counts)
  const to = place(from).add(by.clone().multiply(counts))
  const long = ARM.reduce((sum, name) => sum + (hand.parent!.getObjectByName(`${name}${side}`) ?? hand).position.length(), 0)
  const points = new Quaternion().setFromRotationMatrix(axesOf(hand, pose, from))
  let bones = from
  for (let step = 0; step < STEPS; step++) {
    const here = place(bones)
    const left = to.clone().sub(here)
    // how far each turn takes it (a radian)
    const ways = ARM.flatMap((name) =>
      ([0, 1, 2] as const).map((axis) => {
        const bone = `${name}${side}`
        const way = place({
          ...bones,
          [bone]: added(
            bones[bone],
            turnOf((i) => (i === axis ? NUDGE : 0)),
          ),
        })
        return { bone, axis, way: way.sub(here).divideScalar(NUDGE * RAD) }
      }),
    )
    const sum = (a: 'x' | 'y' | 'z', b: 'x' | 'y' | 'z') => ways.reduce((all, { way }) => all + way[a] * way[b], a === b ? DAMP * long * long : 0)
    const need = left.applyMatrix3(new Matrix3().set(sum('x', 'x'), sum('x', 'y'), sum('x', 'z'), sum('y', 'x'), sum('y', 'y'), sum('y', 'z'), sum('z', 'x'), sum('z', 'y'), sum('z', 'z')).invert()) // prettier-ignore
    const next = { ...bones }
    for (const { bone, axis, way } of ways) {
      const turn = within(way.dot(need) / RAD, STRIDE)
      next[bone] = added(
        next[bone],
        turnOf((i) => (i === axis ? turn : 0)),
      )
    }
    next[hand.name] = turnTo(pose, next, hand, points)
    bones = next
  }
  // what a short arm lacks to the side the hand makes up for by its fingers
  const now = axesOf(hand, pose, bones)
  const along = middle.clone().multiplyScalar(2).applyMatrix4(now).sub(p.setFromMatrixPosition(now))
  const lacks = within((to.x - place(bones).x) / along.length(), Math.sin(MOST_BENT * RAD))
  const bend = new Quaternion().setFromAxisAngle(along.cross(SIDE).normalize(), Math.asin(lacks) * bends)
  return { ...bones, [hand.name]: turnTo(pose, bones, hand, bend.multiply(points)) }
}

/** What a bone is to be turned by to point so (the character's axes), with the rest at `bones`. */
function turnTo(pose: Standing, bones: Turns, bone: Object3D, points: Quaternion): Turn {
  const parent = new Quaternion().setFromRotationMatrix(axesOf(bone.parent!, pose, bones))
  return turnBy(pose.worldOf(bone.parent).multiply(parent.invert()).multiply(points).multiply(pose.worldOf(bone).invert()))
}
