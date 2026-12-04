/**
 * Keeping the frame rate: the render scale goes down a step when frames run late and back up after a
 * long calm, and when even the smallest scale can't keep up, the quality level is told it is too much.
 *
 * Pure: fed frame times, no clocks or browser calls, tested in Vitest.
 */

export interface GovernorSettings {
  /** Frames per second to hold. */
  targetFps: number
  /** Smallest share of the full resolution. */
  minScale: number
  /** Scale change per step. */
  step: number
  /** Seconds between decisions. */
  interval: number
  /** Late by more than this share of the frame budget: step down. */
  headroom: number
  /** Calm decisions in a row before stepping back up. */
  calmToRaise: number
  /** Seconds a scale that was too much is not tried again. */
  cooldown: number
  /** Decisions at the smallest scale, still too slow, before the quality is lowered. */
  slowToDrop: number
  /** Frames longer than this (s) are hitches or a hidden tab, not the steady cost of drawing. */
  hitch: number
}

export type GovernorVerdict = 'none' | 'scale' | 'drop'

export class FrameGovernor {
  /** Share of the full resolution to draw at. */
  scale = 1
  private sum = 0
  private frames = 0
  private elapsed = 0
  private calm = 0
  private slow = 0
  /** The scale that was last too much, and for how long more it is not tried. */
  private failedAt = 2
  private failedFor = 0

  /** Start over at full resolution (a new quality level, a resized window). */
  reset(): void {
    this.scale = 1
    this.sum = this.frames = this.elapsed = this.calm = this.slow = 0
    this.failedAt = 2
    this.failedFor = 0
  }

  /**
   * One frame took `dt` seconds. Returns 'scale' when `scale` changed, 'drop' when the quality should
   * go down a level (the scale is back at 1 for it), else 'none'.
   */
  update(dt: number, s: GovernorSettings): GovernorVerdict {
    this.failedFor = Math.max(0, this.failedFor - Math.min(dt, s.hitch))
    if (dt <= 0 || dt > s.hitch) return 'none'
    this.sum += dt
    this.frames++
    this.elapsed += dt
    if (this.elapsed < s.interval) return 'none'
    const mean = this.sum / this.frames
    this.sum = this.frames = this.elapsed = 0
    const budget = 1 / s.targetFps
    if (mean > budget * (1 + s.headroom)) {
      this.calm = 0
      if (this.scale - s.step >= s.minScale - 1e-6) {
        this.failedAt = this.scale
        this.failedFor = s.cooldown
        this.scale = round(this.scale - s.step)
        return 'scale'
      }
      if (++this.slow >= s.slowToDrop) {
        this.reset()
        return 'drop'
      }
      return 'none'
    }
    this.slow = 0
    if (this.scale < 1 && ++this.calm >= s.calmToRaise) {
      this.calm = 0
      const next = round(Math.min(1, this.scale + s.step))
      if (next >= this.failedAt - 1e-6 && this.failedFor > 0) return 'none'
      this.scale = next
      return 'scale'
    }
    return 'none'
  }
}

const round = (v: number) => Math.round(v * 1000) / 1000
