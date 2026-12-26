import { Vector3 } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { Entity } from '../types'
import type { IsoCamera } from './IsoCamera'
import { sightWindow } from './lodTransition'

/** What is lower than this (blocks) hides nobody. */
export const HIDES_FROM = 1.3
/** Half the width of who is followed, and how wide the edge of a crown is where it starts to thin (blocks). */
const BODY = 0.35
const EDGE = 0.5
/** Things nearer to who is looked at than this share of the way to the camera stand beside them, not before them. */
const BESIDE = 0.03

/**
 * The line from the camera to who it follows: a crown standing in it thins out (pure, tested in
 * tests/engine/render/sightline.test.ts), so one can be seen under the trees at the closest zoom.
 */
export class Sightline {
  /** How much of what stands in the way goes (0…1; 0: nothing does), and seconds to go. */
  share = 0
  time = 0.2
  private gone = new WeakMap<Entity, number>()
  private x = 0
  private y = 0
  private z = 0
  private dx = 0
  private dy = 0
  private dz = 0
  private step = 0
  /** Half the width of what is looked at. */
  private body = BODY

  private readonly seen = new Vector3()

  /**
   * This frame's line, and where in the picture who is followed is. Not from their own eyes, nor in a room; in a filmed
   * scene, to those it is of (`CameraShot.clear`), if it says so.
   */
  watch(iso: IsoCamera, cfg: EngineConfig['camera'], dt: number): void {
    const { shot, camera } = iso
    const filmed = iso.shotWeight >= 0.5
    const subject = filmed ? shot.target : iso.subject
    this.body = filmed ? shot.clear : BODY
    this.share = subject && this.body > 0 && (filmed || !iso.level) && iso.eyeShown < 0.5 ? cfg.seeThrough : 0
    this.time = cfg.seeThroughTime
    if (!subject) return
    this.aim(subject, iso.eye, dt)
    camera.updateMatrixWorld()
    this.seen.copy(subject).project(camera)
    sightWindow.value.set(this.seen.x, this.seen.y, iso.halfWidth / iso.halfHeight, iso.halfHeight)
  }

  /** This frame's line: from who is looked at to the camera. */
  aim(from: { x: number; y: number; z: number }, camera: { x: number; y: number; z: number }, dt: number): void {
    this.x = from.x
    this.y = from.y
    this.z = from.z
    this.dx = camera.x - from.x
    this.dy = camera.y - from.y
    this.dz = camera.z - from.z
    this.step = this.time > 0 ? dt / this.time : 1
  }

  /** How much something `high` and `wide` (its radius) at (x, y, z) stands in the way, 0…1. */
  hides(x: number, y: number, z: number, wide: number, high: number): number {
    if (high < HIDES_FROM) return 0
    const { dx, dz } = this
    const len2 = dx * dx + dz * dz
    if (len2 < 1e-6) return 0
    const px = x - this.x
    const pz = z - this.z
    const along = (px * dx + pz * dz) / len2
    if (along < BESIDE || along > 1.15) return 0
    const at = this.y + this.dy * Math.min(1, along)
    if (at > y + high + this.body) return 0
    const off = Math.abs(px * dz - pz * dx) / Math.sqrt(len2)
    return Math.min(1, Math.max(0, (wide + this.body - off) / EDGE))
  }

  /** How much of a thing goes in this frame, eased. */
  thin(e: Entity, x: number, y: number, z: number, wide: number, high: number): number {
    const want = this.share > 0 ? this.share * this.hides(x, y, z, wide, high) : 0
    const was = this.gone.get(e) ?? 0
    if (want === was) return was
    const now = want > was ? Math.min(want, was + this.step * this.share) : Math.max(want, was - this.step * Math.max(this.share, 0.5))
    if (now > 0) this.gone.set(e, now)
    else this.gone.delete(e)
    return now
  }
}
