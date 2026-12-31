/**
 * Is it the GPU that does not keep up? Frames that come late say nothing of why: a browser saving energy, a screen of
 * 30 frames a second, a busy page all look alike, and the GPU's own timers are not there in every browser (and read
 * high when it idles). So while frames come late one of them is weighed now and then: drawn, and waited for. When a
 * few in a row kept the GPU busy for longer than it has, it is slow, and that is told once.
 *
 * Pure: fed frame times, no clocks or browser calls, tested in Vitest.
 */

export interface SlowGpuSettings {
  /** Seconds after the start (or a change of what is drawn) that say nothing yet: shaders and models are on their way. */
  settle: number
  /** Seconds of frames looked at together. */
  interval: number
  /** Frames this far apart on average (ms) come late. */
  lateMs: number
  /** The GPU has this long for a frame (ms). */
  gpuMs: number
  /** Heavy frames in a row before it is believed. */
  times: number
}

/** A frame longer than this (s) is a hitch, not the steady cost of drawing… */
const HITCH = 0.25
/** …unless so many come one after another: that is how long this GPU takes. */
const HITCHES = 3

export class SlowGpu {
  private settled = 0
  private sum = 0
  private frames = 0
  private heavy = 0
  private long = 0
  private told = false

  /** Start over: something else is drawn now, or with another number of pixels. */
  reset(): void {
    this.settled = this.sum = this.frames = this.heavy = this.long = 0
    this.told = false
  }

  /** The last frame came `dt` seconds after the one before. True when the next one is to be weighed. */
  frame(dt: number, s: SlowGpuSettings): boolean {
    if (this.told || !(dt > 0)) return false
    this.long = dt > HITCH ? this.long + 1 : 0
    if (this.long > 0 && this.long < HITCHES) return false
    if (this.settled < s.settle) {
      this.settled += dt
      return false
    }
    this.sum += dt
    this.frames++
    if (this.sum < s.interval) return false
    const late = (this.sum / this.frames) * 1000 > s.lateMs
    this.sum = this.frames = 0
    if (!late) this.heavy = 0
    return late
  }

  /** A frame was weighed: the GPU was still at it for `gpuMs` after the script was done. True, once, when it is slow. */
  weighed(gpuMs: number, s: SlowGpuSettings): boolean {
    if (this.told) return false
    this.heavy = gpuMs > s.gpuMs ? this.heavy + 1 : 0
    return (this.told = this.heavy >= s.times)
  }
}
