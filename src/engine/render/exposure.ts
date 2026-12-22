/**
 * The eye getting used to the light: how far the picture's exposure moves (in stops, EV) for how bright the frame
 * is, how fast, and the colour grade's profiles blended with it (out in the open, in a room, in deep shade).
 *
 * The frame's brightness comes from the GPU (`LuminanceProbe`: a tiny copy of the scene, the mean of log2 of its
 * luminance, centre weighted). The eye adapts only partly (`strength`) and within limits (`up`, `down`), more
 * slowly to the dark than to the light, and not below `dark`: a night stays a night. Each kind of place keeps its
 * own adaptation, so stepping through a door finds the eye as it was there, not as it was outside.
 *
 * Pure: no three.js, tested in Vitest.
 */
import type { GradeSettings } from './gradeLut'

export interface AdaptRule {
  /** Mean log2 luminance of a plain sunny day (the look `fx.exposure` is set for): no change there. */
  ref: number
  /** How much of the difference the eye makes up (0…1). */
  strength: number
  /** Darker than this (log2) the eye adapts no further. */
  dark: number
  /** At most this many stops brighter, or darker. */
  up: number
  down: number
  /** Stops a second, getting brighter (in the dark) and darker (in the light). */
  brighten: number
  darken: number
}

/** How a profile moves the grade: saturation and contrast multiplied, warmth and lift added. */
export interface GradeShift {
  saturation: number
  contrast: number
  warmth: number
  lift: number
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** The stops the picture should move by for a frame whose mean log2 luminance is `m`. */
export function exposureTarget(m: number, r: AdaptRule): number {
  return clamp((r.ref - Math.max(m, r.dark)) * r.strength, -r.down, r.up)
}

/** `ev` moved toward `target`, at most as fast as the eye goes (brightening and darkening at their own pace). */
export function stepExposure(ev: number, target: number, dt: number, r: AdaptRule): number {
  if (target > ev) return Math.min(target, ev + r.brighten * dt)
  return Math.max(target, ev - r.darken * dt)
}

/**
 * The mean log2 luminance of the probe's pixels (`lo`…`hi` encoded in red, finer in green), weighted to the middle
 * of the picture by `centre` (0: all alike, 1: the edges count for nothing).
 */
export function meanLogLuminance(pixels: ArrayLike<number>, w: number, h: number, lo: number, hi: number, centre: number): number {
  let sum = 0
  let weight = 0
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const v = (pixels[i]! + pixels[i + 1]! / 255) / 255
      const dx = (x + 0.5) / w - 0.5
      const dy = (y + 0.5) / h - 0.5
      const k = 1 - centre * Math.min(1, Math.sqrt(dx * dx + dy * dy) * 2)
      sum += (lo + v * (hi - lo)) * k
      weight += k
    }
  return weight > 0 ? sum / weight : 0
}

/** `base` with the profiles laid over it: `indoor` by `inside` and `shade` by `shaded` (0…1 each), into `out`. */
export function blendGrade(base: GradeSettings, indoor: GradeShift, inside: number, shade: GradeShift, shaded: number, out: GradeSettings): GradeSettings {
  const mix = (a: number, b: number, t: number) => a + (b - a) * t
  out.saturation = base.saturation * mix(1, indoor.saturation, inside) * mix(1, shade.saturation, shaded)
  out.contrast = base.contrast * mix(1, indoor.contrast, inside) * mix(1, shade.contrast, shaded)
  out.warmth = clamp(base.warmth + indoor.warmth * inside + shade.warmth * shaded, -1, 1)
  out.lift = clamp(base.lift + indoor.lift * inside + shade.lift * shaded, 0, 0.2)
  out.liftColor = base.liftColor
  out.shadowTint = base.shadowTint
  out.shadowAmount = base.shadowAmount
  out.highlightTint = base.highlightTint
  out.highlightAmount = base.highlightAmount
  return out
}

/**
 * The eye's state: its exposure (stops) and how far into a room's grade it is, each kind of place remembered.
 * Feed it a place when it changes, a measurement when one comes, and the time every frame.
 */
export class Adaptation {
  /** Stops the picture is moved by now. */
  ev = 0
  /** How far the grade is a room's (0…1). */
  inside = 0
  private target = 0
  private place = ''
  private indoor = false
  /** The next measurement sets the eye at once (a new place: no slow drift in from the last one). */
  private fresh = true
  private readonly kept = new Map<string, number>()

  /** A different place (`key`: the island, a room…), `indoor` or out in the open; false if it is where it was. */
  setPlace(key: string, indoor: boolean): boolean {
    if (key === this.place) return false
    if (this.place) this.kept.set(this.place, this.ev)
    this.place = key
    this.indoor = indoor
    this.ev = this.target = this.kept.get(key) ?? 0
    this.fresh = true
    return true
  }

  /** A measured frame: mean log2 luminance. */
  measured(m: number, r: AdaptRule): void {
    this.target = exposureTarget(m, r)
    if (this.fresh) this.ev = this.target
    this.fresh = false
  }

  /** The time passing (seconds): the eye goes toward what it saw, the grade toward the place's. */
  step(dt: number, r: AdaptRule, gradeSpeed: number): void {
    this.ev = stepExposure(this.ev, this.target, dt, r)
    const want = this.indoor ? 1 : 0
    this.inside = want > this.inside ? Math.min(want, this.inside + gradeSpeed * dt) : Math.max(want, this.inside - gradeSpeed * dt)
  }

  /** How deep in the shade the eye is (0…1): how much it has brightened, out in the open. */
  shaded(r: AdaptRule): number {
    return this.indoor || r.up <= 0 ? 0 : clamp(this.ev / r.up, 0, 1)
  }

  /** Forget every place (a new island). */
  reset(): void {
    this.kept.clear()
    this.place = ''
    this.ev = this.target = this.inside = 0
    this.fresh = true
  }
}
