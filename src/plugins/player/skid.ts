/** Stopping dead out of a run one slides a little, leaning back. When, and how the brakes hold: pure, tested in tests/plugins/player/skid.test.ts. */
import { z } from '@sdk'

export const SkidConfig = z
  .object({
    /** One has to have run this long (s), and to go this much faster than a walk (times). */
    after: z.number().min(0).max(5).default(0.45).meta({ label: 'after a run of (s)', step: 0.05 }),
    over: z.number().min(1).max(3).default(1.15).meta({ label: 'faster than a walk (times)', step: 0.05 }),
    /** How quickly one stops then (1/s; `deceleration` is without a slide), and as slow as this (blocks/s) it is over. */
    brakes: z.number().min(1).max(60).default(6.5).meta({ step: 0.5 }),
    until: z.number().min(0.05).max(3).default(0.35).meta({ label: 'over at (blocks/s)', step: 0.05 }),
  })
  .prefault({})
type SkidRules = z.infer<typeof SkidConfig>

export class Skid {
  private ran = 0
  /** Sliding now. */
  on = false

  /** A tick at `speed` (blocks/s) while one wants to go at `want`: true when a slide begins. */
  tick(speed: number, want: number, walk: number, dt: number, cfg: SkidRules): boolean {
    const fast = speed > walk * cfg.over
    if (want > 0.1) {
      this.ran = fast ? this.ran + dt : 0
      this.on = false
      return false
    }
    const begins = fast && this.ran >= cfg.after
    this.ran = 0
    if (begins) this.on = true
    else if (speed < cfg.until) this.on = false
    return begins
  }

  /** Something else moves one now (a scene, a boat): true if a slide was on. */
  stop(): boolean {
    const was = this.on
    this.on = false
    this.ran = 0
    return was
  }
}
