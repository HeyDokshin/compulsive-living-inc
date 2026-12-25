/** What a body does by itself, standing or going: breathes, shifts its weight, looks about, catches its breath. Pure numbers. */
import { bounce, ease, type Off } from './inertia'
import { follow, within } from './motion'

/** Looks about every so often (seconds, from and how much more), and how fast the head turns (see `ease`). */
const GLANCE_EVERY = [2.2, 4.5] as const
const GLANCE_PACE = 7
/** Stands on one leg for so long (seconds, from and how much more) and goes over to the other so fast. */
const SHIFT_EVERY = [3.5, 5] as const
const SHIFT_PACE = 2.6
/** A run takes the breath away in about so many seconds, and it comes back in so many. */
const TIRED_IN = 4
const RESTED_IN = 3.5
/** Out of breath, one breathes so much faster and deeper. */
const PANT_RATE = 1.6
const PANT_DEPTH = 1.1
/** Setting off and stopping: the body swings after the feet. */
const PUSH_PACE = 11
const PUSH_DAMP = 0.5

export class BodyLife {
  /** −1 out … 1 in, times how deep. */
  breath = 0
  /** −1 on the right leg … 1 on the left. */
  weight = 0
  /** −1 right … 1 left; and up (1) or down. */
  look = 0
  lift = 0
  /** Leaning forward (setting off) or back (stopping), −1…1 or a little over. */
  push = 0
  private phase: number
  private effort = 0
  private lookIn: number
  private lookAt = 0
  private liftAt = 0
  private shiftIn: number
  private side: number
  private readonly looking: Off = { x: 0, v: 0 }
  private readonly lifting: Off = { x: 0, v: 0 }
  private readonly shifting: Off = { x: 0, v: 0 }
  private readonly pushing: Off = { x: 0, v: 0 }

  constructor(private readonly random: () => number = Math.random) {
    this.phase = random()
    this.lookIn = random() * GLANCE_EVERY[1]
    this.shiftIn = random() * SHIFT_EVERY[1]
    this.side = random() < 0.5 ? -1 : 1
  }

  /**
   * `still`: how much one stands (0…1); `running`: how much one runs; `push`: the change of pace (−1…1).
   * `every`: seconds a calm breath takes. `toward`: where to look instead of about (null: nowhere).
   */
  update(dt: number, still: number, running: number, push: number, every: number, toward: ((idle: number) => number) | null): void {
    this.effort += ((running > 0.5 ? 1 : 0) - this.effort) * follow(running > 0.5 ? TIRED_IN : RESTED_IN, dt)
    if (every > 0) this.phase = (this.phase + (dt / every) * (1 + PANT_RATE * this.effort)) % 1
    // in a little quicker than out
    const p = this.phase * Math.PI * 2
    this.breath = Math.sin(p + 0.35 * Math.sin(p)) * (1 + PANT_DEPTH * this.effort)

    if ((this.shiftIn -= dt) <= 0) {
      this.shiftIn = SHIFT_EVERY[0] + this.random() * SHIFT_EVERY[1]
      this.side = (this.side > 0 ? -1 : 1) * (0.55 + this.random() * 0.45)
    }
    this.weight = to(this.shifting, this.weight, this.side * still, SHIFT_PACE, dt)

    if ((this.lookIn -= dt) <= 0) {
      this.lookIn = GLANCE_EVERY[0] + this.random() * GLANCE_EVERY[1]
      this.lookAt = this.random() < 0.4 ? 0 : this.random() * 2 - 1
      this.liftAt = this.random() < 0.5 ? 0 : this.random() * 1.4 - 0.5
    }
    this.look = to(this.looking, this.look, (toward ? toward(this.lookAt) : this.lookAt) * still, GLANCE_PACE, dt)
    this.lift = to(this.lifting, this.lift, this.liftAt * still, GLANCE_PACE, dt)

    this.pushing.x = this.push - push
    bounce(this.pushing, PUSH_PACE, PUSH_DAMP, dt)
    this.push = within(push + this.pushing.x, 1.5)
  }
}

/** `now` eased towards `target`, keeping its speed in `off`. */
function to(off: Off, now: number, target: number, pace: number, dt: number): number {
  off.x = now - target
  return target + ease(off, pace, dt)
}
