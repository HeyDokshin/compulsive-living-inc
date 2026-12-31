/** How a character's ears, tail, bag and hem trail behind it: the end of each is a weight on a spring, in the world. */
import { Matrix4, Quaternion, Vector3, type Object3D } from 'three'
import { gustAt, gustGain, WIND_DELAY } from '../render/wind'
import type { Blending } from './skinnedTypes'
import { SoftDrive } from './softDrive'
import { softLimit, type Hanging } from './softParts'

/** The springs are worked out in steps no longer than this (s); of a long frame, only so much. */
const STEP = 1 / 120
const LONGEST = 0.1
/** Moved further in a frame than one runs (blocks/s, and at least so many blocks), one was put there. */
const TOP_SPEED = 12
const PUT = 0.6
/** Share of its own speed the air takes off a part: a tail streams a little behind a runner. */
const AIR = 0.12
const RAD = Math.PI / 180
/** Degrees a light breeze leans a part that bends one at most; one that bends further gives more, by the root of it. */
const LEAN = 1.3
/** What drags along the ground stays so far above it (blocks). */
const CLEAR = 0.006

type Wind = Pick<Blending, 'windX' | 'windZ' | 'windTime' | 'windWave'>

interface Swing extends Hanging {
  /** Its own turn on what it hangs on, and where its end points then (a unit, in that thing's axes). */
  rest: Quaternion
  along: Vector3
  /** The end: where it is, how fast it goes, where it would be at rest (in the world). */
  end: Vector3
  speed: Vector3
  still: Vector3
  /** How far a light breeze has its end over (a share of how long it is). */
  lean: number
}

export class SoftMotion {
  private readonly swings: Swing[]
  /** What some of them do by themselves; null: none does. */
  private readonly drive: SoftDrive | null
  private readonly was = new Vector3()
  private fresh = true
  private readonly root = new Vector3()
  private readonly pivot = new Vector3()
  private readonly now = new Vector3()
  private readonly moved = new Vector3()
  private readonly back = new Matrix4()
  private readonly turn = new Quaternion()

  constructor(
    private readonly body: Object3D,
    parts: readonly Hanging[],
    seed = 1,
  ) {
    this.drive = parts.some((p) => p.wag || p.twitch) ? new SoftDrive(parts, AIR, seed) : null
    this.swings = parts.map((p) => ({
      ...p,
      rest: p.object.quaternion.clone(),
      along: p.tip.clone().normalize(),
      end: new Vector3(),
      speed: new Vector3(),
      still: new Vector3(),
      lean: Math.tan(LEAN * Math.sqrt(p.most) * RAD),
    }))
  }

  /** Something gladdens it (0…1): the tail wags. */
  glad(share: number): void {
    this.drive?.glad(share)
  }

  /** After the body took its pose for this frame. `strength`: 1 as made, 0 none; `lively`: the same of what they do by themselves; `wind`: none unless told. */
  update(dt: number, strength: number, lively = 1, wind?: Wind): void {
    if (!this.swings.length) return
    if (strength <= 0) {
      if (!this.fresh) for (const s of this.swings) s.object.quaternion.copy(s.rest)
      this.fresh = true
      return
    }
    const time = Math.min(LONGEST, Math.max(0, dt))
    this.body.updateWorldMatrix(true, false)
    this.root.setFromMatrixPosition(this.body.matrixWorld)
    const fresh = this.fresh || this.root.distanceTo(this.was) > Math.max(PUT, TOP_SPEED * time)
    this.was.copy(this.root)
    this.fresh = false
    const scale = this.body.matrixWorld.getMaxScaleOnAxis()
    const drive = lively > 0 ? this.drive : null
    drive?.step(time)
    const blows = wind && (wind.windX !== 0 || wind.windZ !== 0)
    const gust = blows ? gustGain(gustAt(this.root.x, this.root.z, wind.windTime, wind.windWave, WIND_DELAY.fur), wind.windWave[3]!) : 0
    let on: Object3D | null = null
    for (let i = 0; i < this.swings.length; i++) {
      const s = this.swings[i]!
      const parent = s.object.parent
      if (!parent) continue
      if (parent !== on) parent.updateWorldMatrix(true, false)
      on = parent
      this.pivot.copy(s.object.position).applyMatrix4(parent.matrixWorld)
      this.now.copy(s.tip)
      if (drive && !fresh) {
        if (s.wag) this.now.applyAxisAngle(s.wag.about, drive.wag(i) * lively * RAD)
        if (s.twitch) this.now.applyAxisAngle(s.twitch.about, drive.flick(i) * lively * RAD)
      }
      this.now.add(s.object.position).applyMatrix4(parent.matrixWorld)
      if (blows) {
        const over = this.pivot.distanceTo(this.now) * s.lean * gust
        this.now.x += wind.windX * over
        this.now.z += wind.windZ * over
      }
      // a tail lies on the ground, not in it (also when one crouches)
      const floor = this.root.y + (s.under ?? 0) * scale + CLEAR
      const sinks = !fresh && s.under !== undefined && this.now.y < floor
      const long = sinks ? this.pivot.distanceTo(this.now) : 0
      if (sinks) this.lie(this.now, floor, long)
      if (fresh) {
        s.end.copy(this.now)
        s.still.copy(this.now)
        s.speed.set(0, 0, 0)
        s.object.quaternion.copy(s.rest)
        continue
      }
      if (time > 0) this.swing(s, time)
      if (sinks && s.end.y < floor) this.lie(s.end, floor, long)
      // where the end is, in the parent's axes: turn the part to it, so far
      this.back.copy(parent.matrixWorld).invert()
      this.moved.copy(s.end).applyMatrix4(this.back).sub(s.object.position).normalize()
      this.turn.setFromUnitVectors(s.along, this.moved)
      const angle = 2 * Math.acos(Math.min(1, Math.abs(this.turn.w)))
      if (angle > 1e-6) {
        const bend = softLimit(angle * strength, s.most * RAD)
        s.object.quaternion
          .identity()
          .slerp(this.turn, bend / angle)
          .multiply(s.rest)
      } else s.object.quaternion.copy(s.rest)
    }
  }

  /** The end of a part so `long` that would be under the ground goes out along it: straight up it would come nearer, and the part point down the steeper. */
  private lie(end: Vector3, floor: number, long: number): void {
    end.y = floor
    const { x, y, z } = this.pivot
    const flat = Math.hypot(end.x - x, end.z - z)
    const goes = Math.sqrt(Math.max(0, long * long - (y - floor) ** 2))
    if (flat < 1e-6 || goes <= flat) return
    end.x = x + ((end.x - x) * goes) / flat
    end.z = z + ((end.z - z) * goes) / flat
  }

  /** The end of one part pulled to where it would rest, which moved from `still` to `now` over `time`. */
  private swing(s: Swing, time: number): void {
    const steps = Math.max(1, Math.ceil(time / STEP - 1e-6))
    const h = time / steps
    const pull = (s.freq * Math.PI * 2) ** 2
    const drag = 2 * s.damp * s.freq * Math.PI * 2
    this.moved.subVectors(this.now, s.still).divideScalar(time)
    for (let i = 0; i < steps; i++) {
      s.still.addScaledVector(this.moved, h)
      s.speed.x += (pull * (s.still.x - s.end.x) - drag * (s.speed.x - this.moved.x * (1 - AIR))) * h
      s.speed.y += (pull * (s.still.y - s.end.y) - drag * (s.speed.y - this.moved.y * (1 - AIR))) * h
      s.speed.z += (pull * (s.still.z - s.end.z) - drag * (s.speed.z - this.moved.z * (1 - AIR))) * h
      s.end.addScaledVector(s.speed, h)
    }
    s.still.copy(this.now)
    // never further off than it is long: on the far side it would turn over
    const reach = this.pivot.distanceTo(this.now)
    this.moved.subVectors(s.end, this.now)
    if (this.moved.lengthSq() > reach * reach) s.end.copy(this.now).add(this.moved.setLength(reach))
  }
}
