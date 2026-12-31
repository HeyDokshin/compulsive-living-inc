/**
 * Feet on the drawn ground, over the pose the clips gave: a foot with the weight on it stays where it stepped and rolls
 * over its ball, one in the air is on its way to where the clip has it. Whatever changes (it lands, lifts, the ground or
 * the clip is another one), the foot goes on from where it was as fast as it was going, so nothing jumps.
 */
import { Quaternion, Vector3, type Object3D } from 'three'
import { bounce, ease, reachFor, type Off } from './inertia'
import { approach, follow, smooth, turned, within } from './motion'

/** Height of the drawn support near the visual root, or undefined over water, air or a tall obstacle. */
export type FootGround = (x: number, z: number, rootY: number, reach: number) => number | undefined

export const FEET = [
  ['footL', 'footR'],
  ['LeftFoot', 'RightFoot'],
  ['mixamorigLeftFoot', 'mixamorigRightFoot'],
] as const

/** A foot has come down: the middle of its sole at (x, z), which way it points, how long it is, which one (-1 left, 1 right). */
export type FootLanding = (x: number, z: number, yaw: number, length: number, side: number) => void

/** The sole of a foot as it stands in the file: the back of the heel and the tip of the toes, in its own bones' axes. */
export interface Sole {
  heel: Vector3
  /** In the axes of the toe bone, where there is one. */
  tip: Vector3
}

/** Where a foot is over the ground now (one object for as long as the foot lasts, written anew each frame). */
export interface FootSpot {
  /** The ground under the middle of its sole (world). */
  x: number
  y: number
  z: number
  /** Which way it points, and how steeply the ground goes up that way (radians). */
  yaw: number
  pitch: number
  /** From heel to toes (blocks). */
  length: number
  /** 0…1: how much of the body is on it. */
  press: number
  /** How high its sole is over that ground (blocks). */
  height: number
}

/** How fast (a second, see `ease`) a foot gives up what it is off by: landed, in the air, stepping back into its place, tilting to the ground. */
const LAND = 50
const SWING = 20
/** Share of its speed over the ground a foot still has as it lands: the sole grips. */
const SLIDE = 0.4
const STEP = 28
const TILT = 24
/** The hips: down to what the legs reach, and how they give when the body is dropped or lifted. */
const HIPS = 22
const HIPS_DAMP = 0.62
/** Share of a jolt from below the hips do not take at once (the knees do), and the most it may be (leg lengths a second). */
const GIVE = 0.5
const GIVE_MOST = 14
/** Shares of a leg: how far it reaches, over how much it slows down before, how low the hips go for it. */
const REACH = 0.995
const SOFT = 0.05
const LOWEST = 0.4
const FOLDED = 0.5
/** Up the stairs the hips go up with the higher foot: by this share of how far the ground under it is over the body's. */
const CLIMB = 0.7
/** A foot in the air minds the ground this many seconds ahead. */
const AHEAD = 0.05
/** Standing, a foot this far from its place (leg lengths; radians) steps back to it. */
const ASTRAY = 0.2
const ASKEW = 0.3
/** This far from where the clip has it, it is let go (walking on, a clip that lingers over its step falls behind a good deal). */
const FAR = 1.5
/**
 * Stretched further than this (leg lengths) a foot that trails the hip so far on its way is torn off the ground, whatever the clip says.
 * One that lands ahead may be out of reach for a moment: the leg lands straight and the hips are still on their way down
 * (Osya's left one is 1.16 legs away then; torn off at 1.12 it stood on nothing all through her slow walk).
 */
const TORN = 1
const TRAILS = 0.3
const TORN_AHEAD = 1.2
/** The ground it finds is no higher or lower than this. */
const TALL = 0.8
/** How fast a foot gets out of the ground that rose under it. */
const OUT = 60
/** The ground that changes by more than this in a frame (leg lengths) is an edge, however fast the foot goes over it. */
const EDGE = 0.35
/** …slower the higher it has to go (a leg length: so many times): up a step it swings, it does not shoot. */
const OUT_TALL = 2
/** …or turned further than this: standing, and on the way (one does not walk round on the ball of a foot for long). */
const TWISTED = 1.1
const PIVOT = 0.55
/** Such a step: seconds, and how high (leg lengths). */
const STEP_TIME = 0.24
const STEP_LIFT = 0.2
/** A foot is not turned over its ground further than this (radians): the leg would wring. */
const MOST_TWIST = 1.35
/** Turned faster than this (radians a second) one was set facing another way: the feet do not take up that speed. */
const MOST_TURNING = 8
const MAX_SLOPE = 0.65
/** The joints of a leg turn no faster than this (radians a second): in the air, and with the weight on it (then the sole would creep). */
const QUICK = 34
const QUICKEST = 52
/** The knee of a straight leg bends to the front: how much that counts against the bend it has. */
const FRONT = 0.04
const UP = new Vector3(0, 1, 0)

interface Leg {
  thigh: Object3D
  shin: Object3D
  foot: Object3D
  toe: Object3D | null
  sole: Sole
  /** From the ball to the tip of the toes and back to the heel (the file's units). */
  fore: number
  aft: number
  spot: FootSpot
  upper: number
  lower: number
  /** Where the knee points, in the thigh's own axes. */
  front: Vector3
  /** This frame's pose of the clips, in the world. */
  hip: Vector3
  knee: Vector3
  ankle: Vector3
  ball: Vector3
  heel: Vector3
  tip: Vector3
  qParent: Quaternion
  qThigh: Quaternion
  qShin: Quaternion
  qFoot: Quaternion
  /** With the weight on it: where its ball stands and which way it faces there. */
  planted: boolean
  anchor: Vector3
  anchorYaw: number
  /** The clip's ball last frame, and the ball as drawn last frame with its speed. */
  was: Vector3
  drawn: Vector3
  speed: Vector3
  /** What is left from where it was to where it should be. */
  x: Off
  y: Off
  z: Off
  yaw: Off
  tilt: number
  /** From the hip to where the ankle was to be, last frame. */
  far: number
  /** The ground it was over last frame. */
  base: number
  /** 0…1: how much of the body is on it. */
  weight: number
  /** Off the ground before its time: it does not land until the clip has lifted it, too. */
  torn: boolean
  /** A step back into its place: seconds left. */
  stepping: number
  target: Vector3
  rotation: Quaternion
  /** The thigh and the shin as drawn last frame. */
  wasThigh: Quaternion
  wasShin: Quaternion
}

const v3 = () => new Vector3()
const nil = (): Off => ({ x: 0, v: 0 })

function legOf(body: Object3D, foot: Object3D, height: number, given: Sole | undefined): Leg | null {
  const shin = foot.parent
  const thigh = shin?.parent
  if (!shin || !thigh?.parent || !foot.position.lengthSq() || !shin.position.lengthSq()) return null
  const toe = foot.children[0] && /toe/i.test(foot.children[0].name) ? foot.children[0] : null
  body.updateWorldMatrix(true, true)
  const under = foot.worldToLocal(body.localToWorld(body.worldToLocal(foot.getWorldPosition(v3())).setY(height)))
  const front = v3().set(0, 0, 1).transformDirection(body.matrixWorld).applyQuaternion(thigh.getWorldQuaternion(new Quaternion()).invert())
  const sole = given ?? { heel: under, tip: toe ? toe.worldToLocal(foot.localToWorld(under.clone())) : under.clone() }
  const fore = sole.tip.length()
  return {
    ...{ thigh, shin, foot, toe, front, upper: shin.position.length(), lower: foot.position.length() },
    ...{ sole, fore, aft: toe ? toe.position.distanceTo(sole.heel) : fore },
    spot: { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, length: 0, press: 0, height: 0 },
    ...{ hip: v3(), knee: v3(), ankle: v3(), ball: v3(), heel: v3(), tip: v3() },
    ...{ qParent: new Quaternion(), qThigh: new Quaternion(), qShin: new Quaternion(), qFoot: new Quaternion() },
    ...{ planted: false, anchor: v3(), anchorYaw: 0, was: v3(), drawn: v3(), speed: v3() },
    ...{ x: nil(), y: nil(), z: nil(), yaw: nil(), far: 0, base: 0, tilt: 0, weight: 0, torn: false, stepping: 0, target: v3(), rotation: new Quaternion() },
    ...{ wasThigh: new Quaternion(), wasShin: new Quaternion() },
  }
}

/** `at` (in the axes of something turned by `q`, standing at `from`) in the world. */
const place = (out: Vector3, at: Vector3, scale: number, q: Quaternion, from: Vector3) => out.copy(at).multiplyScalar(scale).applyQuaternion(q).add(from)

export class FootPlacement {
  private readonly root = v3()
  private readonly lastRoot = v3()
  /** Which way the body goes over the ground (none: it stands). */
  private readonly going = v3()
  private readonly scale = v3()
  private readonly a = v3()
  private readonly b = v3()
  private readonly c = v3()
  private readonly q = new Quaternion()
  private readonly r = new Quaternion()
  private fresh = true
  private yaw = 0
  private wasYaw = 0
  private falling = 0
  private drop = 0
  private readonly hipsOff: Off = nil()
  private down = 0
  /** 0…1: is it on the way up? */
  private climbs = 0
  /** How steeply the ground goes up ahead (rise over run). */
  slope = 0
  /** The soles go along with the body instead of standing. */
  slides = false
  /** Told of every step. */
  landed: FootLanding | null = null
  /** How much the feet keep to the ground (0…1). */
  private held = 0
  private readonly both: readonly [FootSpot, FootSpot]
  /** Where the feet are, left and right; null while they do not keep to the ground. */
  get spots(): readonly [FootSpot, FootSpot] | null {
    return this.held > 0 ? this.both : null
  }

  static bind(body: Object3D, hips: Object3D, height: number, soles?: readonly Sole[]): FootPlacement | null {
    for (const names of FEET) {
      const legs = names.map((name, i) => {
        const foot = body.getObjectByName(name)
        return foot ? legOf(body, foot, height, soles?.[i]) : null
      })
      if (legs[0] && legs[1]) return new FootPlacement(body, hips, [legs[0], legs[1]])
    }
    return null
  }

  private constructor(
    private readonly body: Object3D,
    private readonly hips: Object3D,
    private readonly legs: readonly [Leg, Leg],
  ) {
    this.both = [legs[0].spot, legs[1].spot]
  }

  /** Start anew: the next frame the feet are where the clips have them. */
  reset(): void {
    this.fresh = true
    this.slope = 0
    this.held = 0
  }

  /**
   * After the clips' pose of this frame. `influence`: 0 leaves it as it is. `left`, `right`: how much of the weight the
   * clips put on each foot (over a half: it stands). `standing`: feet astray step back into their places.
   */
  update(dt: number, ground: FootGround, influence: number, yaw: number, left = 1, right = 1, standing = false): void {
    if (influence <= 0) return this.reset()
    this.body.updateWorldMatrix(true, false)
    this.root.setFromMatrixPosition(this.body.matrixWorld)
    const scale = this.scale.setFromMatrixScale(this.body.matrixWorld).y
    if (scale <= 1e-5) return this.reset()
    this.held = influence
    const size = (this.legs[0].upper + this.legs[0].lower) * scale
    if (this.lastRoot.distanceToSquared(this.root) > size * size * 16) this.fresh = true
    const fresh = this.fresh
    // (a frame of no length: everything stays, but the pose is a new one)
    const h = dt > 0 ? dt : 1 / 240
    const fall = fresh ? 0 : (this.root.y - this.lastRoot.y) / h
    this.going.subVectors(this.root, this.lastRoot).setY(0)
    if (this.slides && !fresh) for (const leg of this.legs) if (leg.planted) leg.anchor.add(this.going)
    this.going.normalize()
    this.lastRoot.copy(this.root)
    if (fresh) ((this.hipsOff.x = this.hipsOff.v = 0), (this.falling = 0), (this.yaw = yaw), (this.down = 0))
    this.wasYaw = this.yaw
    this.yaw = yaw
    const turning = within(turned(this.wasYaw, yaw) / h, MOST_TURNING)
    this.fresh = false

    // where the legs are by the clips
    this.hips.parent?.updateWorldMatrix(true, false)
    this.hips.updateWorldMatrix(false, false)
    for (const leg of this.legs) {
      const parent = leg.thigh.parent!
      if (parent !== this.hips) parent.updateWorldMatrix(true, false)
      parent.matrixWorld.decompose(this.a, leg.qParent, this.b)
      leg.hip.copy(leg.thigh.position).applyMatrix4(parent.matrixWorld)
      leg.qThigh.multiplyQuaternions(leg.qParent, leg.thigh.quaternion)
      place(leg.knee, leg.shin.position, scale, leg.qThigh, leg.hip)
      leg.qShin.multiplyQuaternions(leg.qThigh, leg.shin.quaternion)
      place(leg.ankle, leg.foot.position, scale, leg.qShin, leg.knee)
      leg.qFoot.multiplyQuaternions(leg.qShin, leg.foot.quaternion)
    }

    let need = 0
    let slack = size
    let higher = 0
    for (let i = 0; i < 2; i++) {
      const leg = this.legs[i]!
      this.tread(leg, this.legs[1 - i]!, h, ground, i ? right : left, standing, scale, size, turning, influence, fresh)
      // the hips come down so far that the leg reaches
      const side = Math.hypot(leg.hip.x - leg.target.x, leg.hip.z - leg.target.z)
      const most = size * (REACH - SOFT)
      const over = leg.target.y + Math.sqrt(Math.max(0, most * most - side * side)) - leg.hip.y
      need = Math.min(need, Math.max(-size * LOWEST, over) * leg.weight)
      // (going down, the one in the air has to come down on what is under it)
      slack = Math.min(slack, over + size * (1 - leg.weight), over - Math.max(0, leg.drawn.y - leg.base) + size * this.climbs)
      higher = Math.max(higher, leg.base - this.root.y)
    }
    // …and up, as far as the one below allows
    this.climbs = fresh ? 0 : this.climbs + ((fall > size * 0.5 ? 1 : 0) - this.climbs) * follow(1 / HIPS, h)
    if (need >= 0) need = Math.min(Math.max(0, slack), higher * CLIMB)
    this.down = fresh ? need : this.down + (need - this.down) * follow(1 / HIPS, h)
    // dropped or lifted all at once, the body goes on as it went for a moment and the knees give
    const jolt = fresh ? 0 : within(fall - this.falling, GIVE_MOST * size)
    this.falling = fall
    this.hipsOff.v -= jolt * GIVE
    this.drop = within(bounce(this.hipsOff, HIPS, HIPS_DAMP, h), size * LOWEST)
    this.drop = Math.max(-size * LOWEST, this.down + Math.min(this.drop, size * 0.06)) * influence
    this.a.setFromMatrixPosition(this.hips.matrixWorld)
    this.a.y += this.drop
    this.hips.parent?.worldToLocal(this.a)
    this.hips.position.copy(this.a)
    for (const leg of this.legs) {
      leg.hip.y += this.drop
      leg.knee.y += this.drop
      if (influence < 1) {
        leg.target.lerp(this.b.copy(leg.ankle), 1 - influence)
        leg.rotation.slerp(leg.qFoot, 1 - influence)
      }
      leg.ankle.y += this.drop
      this.solve(leg, scale, fresh || dt <= 0 ? Infinity : (leg.planted ? QUICKEST : QUICK) * h)
    }
    this.lean(ground, influence, size * 0.6, h)
  }

  /** Where one foot goes this frame: `target` (the ankle) and `rotation`, in the world. */
  private tread(
    leg: Leg,
    other: Leg,
    dt: number,
    ground: FootGround,
    share: number,
    standing: boolean,
    scale: number,
    size: number,
    turning: number,
    influence: number,
    fresh: boolean,
  ): void {
    const root = this.root.y
    const reach = size * TALL
    const yaw = this.yaw
    // the clip's foot: its ball, and how high its sole is over the floor the body stands on
    if (leg.toe) place(leg.ball, leg.toe.position, scale, leg.qFoot, leg.ankle)
    else leg.ball.copy(leg.ankle)
    const lift = Math.max(0, this.lowest(leg, leg.qFoot, leg.ankle, scale) - root)
    const by = turned(leg.anchorYaw, yaw)

    // does it stand, or go?
    if (share < 0.4) leg.torn = false
    let stands = leg.planted ? share > 0.4 : share > 0.6 && !leg.torn && (leg.stepping <= 0 || fresh)
    if (leg.stepping > 0) {
      leg.stepping -= dt
      stands = leg.stepping <= 0 && share > 0.4
    }
    let floor = ground(leg.planted ? leg.anchor.x : leg.ball.x, leg.planted ? leg.anchor.z : leg.ball.z, root, reach)
    if (leg.planted && stands) {
      const away = Math.hypot(leg.anchor.x - leg.ball.x, leg.anchor.z - leg.ball.z)
      const behind = (leg.hip.x - leg.anchor.x) * this.going.x + (leg.hip.z - leg.anchor.z) * this.going.z
      const astray = standing && (away > size * ASTRAY || Math.abs(by) > ASKEW) && other.stepping <= 0 && other.planted
      const torn = away > size * FAR || Math.abs(by) > (standing ? TWISTED : PIVOT) || leg.far > size * (behind > size * TRAILS ? TORN : TORN_AHEAD)
      if (astray || torn) stands = false
      // standing (or turning where one stands) it is a step of its own; going, the clip's comes early
      if (astray || (torn && standing)) leg.stepping = STEP_TIME
      else if (torn) leg.torn = true
      if (floor === undefined) stands = false
    }
    if (floor === undefined) stands = false

    if (stands !== leg.planted || fresh) {
      // on from where it was drawn last frame, as fast as it went
      const { x, y, z } = leg.drawn
      const wasTurned = leg.planted ? leg.anchorYaw + leg.yaw.x : this.wasYaw + leg.yaw.x
      if (stands) {
        leg.anchor.set(fresh ? leg.ball.x : x, 0, fresh ? leg.ball.z : z)
        floor = ground(leg.anchor.x, leg.anchor.z, root, reach) ?? floor
        leg.anchorYaw = fresh ? yaw : wasTurned
        set(leg.x, 0, leg.speed.x * SLIDE)
        set(leg.z, 0, leg.speed.z * SLIDE)
        set(leg.y, y - floor!, leg.speed.y)
        leg.base = floor!
        set(leg.yaw, 0, leg.yaw.v)
        if (this.landed) {
          // from the ball back to the heel and on to the tip of the toes
          const mid = ((leg.fore - leg.aft) / 2) * scale
          const { x: ax, z: az } = leg.anchor
          this.landed(
            ax + Math.sin(leg.anchorYaw) * mid,
            az + Math.cos(leg.anchorYaw) * mid,
            leg.anchorYaw,
            (leg.fore + leg.aft) * scale,
            leg === this.legs[0] ? -1 : 1,
          )
        }
      } else {
        const under = floor ?? root
        leg.base = under
        set(leg.x, x - leg.was.x, leg.speed.x - (leg.ball.x - leg.was.x) / dt)
        set(leg.z, z - leg.was.z, leg.speed.z - (leg.ball.z - leg.was.z) / dt)
        set(leg.y, y - under - lift, leg.speed.y)
        set(leg.yaw, turned(this.wasYaw, wasTurned), leg.yaw.v - turning)
      }
      if (fresh) for (const o of [leg.x, leg.y, leg.z, leg.yaw]) set(o, 0, 0)
      if (fresh) ((leg.weight = stands ? 1 : 0), (leg.torn = false), (leg.stepping = 0), (leg.tilt = 0))
      leg.planted = stands
    }
    leg.was.copy(leg.ball)
    // half on the ground yet (getting up from a seat): the place it stands on comes with it
    if (stands && influence < 1) {
      leg.anchor.x += (leg.ball.x - leg.anchor.x) * (1 - influence)
      leg.anchor.z += (leg.ball.z - leg.anchor.z) * (1 - influence)
      leg.anchorYaw += turned(leg.anchorYaw, yaw) * (1 - influence)
    }
    const pace = stands ? LAND : leg.stepping > 0 ? STEP : SWING
    ease(leg.x, pace, dt)
    ease(leg.z, pace, dt)
    ease(leg.y, leg.y.x < 0 ? OUT / (1 - (OUT_TALL * leg.y.x) / size) : stands ? LAND : SWING * 1.4, dt)
    ease(leg.yaw, pace, dt)
    leg.weight = approach(leg.weight, stands ? 1 : 0, dt / 0.09)

    // which way it faces, tilted to the ground under its ends
    const facing = within(stands ? turned(yaw, leg.anchorYaw + leg.yaw.x) : leg.yaw.x, MOST_TWIST)
    leg.rotation.multiplyQuaternions(this.q.setFromAxisAngle(UP, facing), leg.qFoot)
    const bx = (stands ? leg.anchor.x : leg.ball.x) + leg.x.x
    const bz = (stands ? leg.anchor.z : leg.ball.z) + leg.z.x
    const way = yaw + facing
    if (!stands) {
      // over an edge: the foot is up before it gets there
      const ax = leg.speed.x * AHEAD
      const az = leg.speed.z * AHEAD
      const ahead = ground(bx + ax, bz + az, root, reach)
      const grade = Math.tan(leg.tilt) * (ax * Math.sin(way) + az * Math.cos(way))
      if (ahead !== undefined) floor = floor === undefined ? ahead : Math.max(floor, ahead - grade)
    }
    const fore = size * 0.3
    const sx = Math.sin(way) * fore
    const sz = Math.cos(way) * fore
    const base = floor ?? root
    // the ground itself jumps (a stair's edge): the foot does not
    const jump = base - leg.base
    if (!fresh && Math.abs(jump) > Math.min(size * EDGE, Math.hypot(leg.speed.x, leg.speed.z) * dt * 1.5 + size * 0.03)) leg.y.x -= jump
    leg.base = base
    const front = ground(bx + sx, bz + sz, root, reach)
    const back = ground(bx - sx, bz - sz, root, reach)
    const rise = front === undefined || back === undefined || Math.abs(front - back) > fore * 1.6 ? 0 : Math.atan2(front - back, fore * 2)
    leg.tilt += (rise - leg.tilt) * (fresh ? 1 : follow(1 / TILT, dt))
    if (Math.abs(leg.tilt) > 1e-4) leg.rotation.premultiply(this.q.setFromAxisAngle(this.a.set(Math.cos(way), 0, -Math.sin(way)), -leg.tilt))

    // the ankle over the ball, so high that the sole just touches
    if (leg.toe) this.a.copy(leg.toe.position).multiplyScalar(scale).applyQuaternion(leg.rotation)
    else this.a.set(0, 0, 0)
    leg.target.set(bx - this.a.x, 0, bz - this.a.z)
    const sole = this.lowest(leg, leg.rotation, leg.target, scale, bx, bz, Math.tan(leg.tilt), Math.sin(way), Math.cos(way))
    let high = stands ? 0 : lift
    if (leg.stepping > 0) high += size * STEP_LIFT * Math.sin((Math.PI * leg.stepping) / STEP_TIME)
    let up = leg.y.x + high
    const side = Math.hypot(leg.target.x - leg.hip.x, leg.target.z - leg.hip.z)
    // in the air it goes along with the body: the ground far below it is no longer its business
    const least = leg.hip.y + this.drop - Math.sqrt(Math.max(0, (size * REACH) ** 2 - side * side)) - (base + up - sole)
    if (!stands && least > 0) ((up += least), (leg.y.x += least))
    leg.target.y = base + up - sole
    // (a leg folds only so far)
    const top = leg.hip.y + this.drop - Math.sqrt(Math.max(0, (size * FOLDED) ** 2 - side * side))
    if (leg.target.y > top - size * 0.1) leg.target.y = top - size * 0.1 + reachFor(leg.target.y - top + size * 0.1, size * 0.1, size * 0.1)
    leg.speed.set((bx - leg.drawn.x) / dt, (base + up - leg.drawn.y) / dt, (bz - leg.drawn.z) / dt)
    if (fresh) leg.speed.set(0, 0, 0)
    leg.drawn.set(bx, base + up, bz)
    // (with no ground found there is nothing it could press on, or shade)
    this.mark(leg, way, scale, floor === undefined ? 0 : influence)
  }

  /** Notes where the foot is, from its ends as `lowest` left them (one that stands on its toes points as the body does). */
  private mark({ spot, heel, tip, drawn, base, tilt, weight, fore, aft }: Leg, way: number, scale: number, influence: number): void {
    const dx = tip.x - heel.x
    const dz = tip.z - heel.z
    spot.length = (fore + aft) * scale
    spot.x = heel.x + dx / 2
    spot.z = heel.z + dz / 2
    spot.yaw = Math.hypot(dx, dz) > spot.length / 2 ? Math.atan2(dx, dz) : way
    spot.pitch = tilt
    spot.y = base + Math.tan(tilt) * ((spot.x - drawn.x) * Math.sin(way) + (spot.z - drawn.z) * Math.cos(way))
    spot.press = weight * influence
    spot.height = Math.max(0, drawn.y - base)
  }

  /** The lowest point of a foot turned by `q` with its ankle at `ankle`, over a slope of `grade` through (x, z) going up along (sx, sz). */
  private lowest(leg: Leg, q: Quaternion, ankle: Vector3, scale: number, x = 0, z = 0, grade = 0, sx = 0, sz = 0): number {
    place(leg.heel, leg.sole.heel, scale, q, ankle)
    if (leg.toe) {
      this.r.multiplyQuaternions(q, leg.toe.quaternion)
      place(this.c, leg.toe.position, scale, q, ankle)
      place(leg.tip, leg.sole.tip, scale, this.r, this.c)
    } else place(leg.tip, leg.sole.tip, scale, q, ankle)
    const heel = leg.heel.y - grade * ((leg.heel.x - x) * sx + (leg.heel.z - z) * sz)
    const tip = leg.tip.y - grade * ((leg.tip.x - x) * sx + (leg.tip.z - z) * sz)
    return Math.min(heel, tip)
  }

  /** Bend one leg so that its ankle is at `target`: the knee keeps to the side it bends to. No joint turns further than `most`. */
  private solve(leg: Leg, scale: number, most: number): void {
    const a = leg.upper * scale
    const b = leg.lower * scale
    const full = a + b
    const old = this.a.subVectors(leg.ankle, leg.hip).normalize()
    const knee = this.b.subVectors(leg.knee, leg.hip)
    // how it bends now, square to the leg, and to the front if it hardly does
    knee.addScaledVector(old, -knee.dot(old))
    const front = this.c.copy(leg.front).applyQuaternion(leg.qThigh)
    front.addScaledVector(old, -front.dot(old))
    knee.addScaledVector(front, full * FRONT)
    const aim = this.c.subVectors(leg.target, leg.hip)
    const far = aim.length()
    leg.far = far
    if (far < 1e-5) return
    aim.divideScalar(far)
    // (turned with the leg)
    knee.applyQuaternion(this.q.setFromUnitVectors(old, aim))
    knee.addScaledVector(aim, -knee.dot(aim)).normalize()
    const reach = Math.max(Math.abs(a - b) + 1e-4, reachFor(far, full * REACH, full * SOFT))
    const along = (a * a + reach * reach - b * b) / (2 * reach)
    const out = Math.sqrt(Math.max(0, a * a - along * along))
    // the thigh to the new knee, the shin to the ankle, the foot as it should stand
    const to = knee.multiplyScalar(out).addScaledVector(aim, along)
    const ankle = aim.multiplyScalar(reach).sub(to).normalize()
    this.a.subVectors(leg.knee, leg.hip).normalize()
    this.q.setFromUnitVectors(this.a, to.normalize()).multiply(leg.qThigh)
    leg.thigh.quaternion.copy(this.r.copy(leg.qParent).invert()).multiply(this.q)
    hurry(leg.thigh.quaternion, leg.wasThigh, most)
    leg.qThigh.multiplyQuaternions(leg.qParent, leg.thigh.quaternion)
    leg.qShin.multiplyQuaternions(leg.qThigh, leg.shin.quaternion)
    this.a.copy(leg.foot.position).normalize().applyQuaternion(leg.qShin)
    this.q.setFromUnitVectors(this.a, ankle).multiply(leg.qShin)
    leg.shin.quaternion.copy(this.r.copy(leg.qThigh).invert()).multiply(this.q)
    hurry(leg.shin.quaternion, leg.wasShin, most)
    this.q.multiplyQuaternions(leg.qThigh, leg.shin.quaternion)
    leg.foot.quaternion.copy(this.r.copy(this.q).invert()).multiply(leg.rotation)
  }

  private lean(ground: FootGround, influence: number, span: number, dt: number): void {
    const dx = Math.sin(this.yaw) * span
    const dz = Math.cos(this.yaw) * span
    const forward = ground(this.root.x + dx, this.root.z + dz, this.root.y, span * 1.7)
    const back = ground(this.root.x - dx, this.root.z - dz, this.root.y, span * 1.7)
    const grade = forward === undefined || back === undefined ? 0 : (forward - back) / (2 * span)
    this.slope += (within(grade, MAX_SLOPE) * smooth(influence) - this.slope) * follow(0.12, dt)
  }
}

/** Turn no further than `most` from where it `was`; that is where it was, next time. */
function hurry(now: Quaternion, was: Quaternion, most: number): void {
  const angle = now.angleTo(was)
  if (angle > most) now.copy(was.slerp(now, most / angle))
  else was.copy(now)
}

function set(off: Off, x: number, v: number): void {
  off.x = x
  off.v = v
}
