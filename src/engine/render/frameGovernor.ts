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

export interface FrameTiming {
  /** Synchronous CPU render work for the previous frame (seconds), if measured. */
  cpuTime?: number
  /** Hardware GPU timer query duration for the frame (seconds), if supported by the browser. */
  gpuTime?: number
}

export class FrameGovernor {
  /** Share of the full resolution to draw at. */
  scale = 1
  private sum = 0
  private cpuSum = 0
  private gpuSum = 0
  private gpuSamples = 0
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
    this.sum = this.cpuSum = this.gpuSum = this.gpuSamples = this.frames = this.elapsed = this.calm = this.slow = 0
    this.failedAt = 2
    this.failedFor = 0
  }

  /**
   * One frame took `dt` seconds. Optional `timing` separates GPU load from CPU work so dynamic
   * resolution only steps down on GPU-bound pressure rather than blurring the scene during CPU spikes.
   * Returns 'scale' when `scale` changed, 'drop' when the quality should go down a level, else 'none'.
   */
  update(dt: number, s: GovernorSettings, timing?: FrameTiming): GovernorVerdict {
    this.failedFor = Math.max(0, this.failedFor - Math.min(dt, s.hitch))
    if (dt <= 0 || dt > s.hitch) return 'none'
    this.sum += dt
    if (timing?.cpuTime !== undefined && timing.cpuTime >= 0) this.cpuSum += Math.min(timing.cpuTime, dt)
    if (timing?.gpuTime !== undefined && timing.gpuTime > 0) {
      this.gpuSum += timing.gpuTime
      this.gpuSamples++
    }
    this.frames++
    this.elapsed += dt
    if (this.elapsed < s.interval) return 'none'
    const mean = this.sum / this.frames
    const meanCpu = this.cpuSum / this.frames
    const hasGpu = this.gpuSamples > 0
    const meanGpu = hasGpu ? this.gpuSum / this.gpuSamples : 0
    this.sum = this.cpuSum = this.gpuSum = this.gpuSamples = this.frames = this.elapsed = 0
    const budget = 1 / s.targetFps
    const limit = budget * (1 + s.headroom)
    // When hardware GPU timer queries are available, only treat the frame as GPU-bound if GPU time
    // itself is over budget and explains the lateness: a GPU with time to spare runs slowly and may read
    // over budget while something else holds the frames back. (On Metal the timer reads high whatever the cause, so
    // there a busy CPU may still be taken for the GPU.) Without timers (Safari / WebKit / software GL), avoid scaling
    // down resolution when synchronous CPU work alone accounts for >= 85% of the frame time (CPU-bound hitch).
    const cpuBound = hasGpu ? meanGpu <= limit || meanGpu < mean * BUSY : meanCpu > budget && meanCpu >= mean * BUSY
    // Frames must really come late: an idle GPU runs slowly to save power, so its timer reads high at a steady rate.
    const gpuOverBudget = mean > limit && !cpuBound
    if (gpuOverBudget) {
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
    if (this.scale < 1 && mean <= limit && ++this.calm >= s.calmToRaise) {
      this.calm = 0
      const next = round(Math.min(1, this.scale + s.step))
      if (next >= this.failedAt - 1e-6 && this.failedFor > 0) return 'none'
      this.scale = next
      return 'scale'
    }
    return 'none'
  }
}

/** What keeps a frame late is busy for at least this share of it. */
const BUSY = 0.85

const round = (v: number) => Math.round(v * 1000) / 1000
