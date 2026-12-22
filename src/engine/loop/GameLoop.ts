import type { TickContext, TickPhase } from '../types'
import type { Scheduler } from './Scheduler'

export const TICK_PHASES: TickPhase[] = ['input', 'preUpdate', 'update', 'postUpdate']

export interface LoopOptions {
  tickRate: number
  /** Longest real-time gap simulated in one frame (prevents the "spiral of death" after a tab switch). */
  maxFrameTime?: number
  /** Maximum fixed simulation ticks executed before rendering a frame (prevents catch-up stalls). */
  maxTicksPerFrame?: number
  onTickEnd?: () => void
}

/**
 * Fixed-step simulation + variable-rate rendering.
 * `advance(seconds)` is pure (no rAF), which makes the loop testable.
 */
export class GameLoop {
  tick = 0
  time = 0
  paused = false
  timeScale = 1
  private accumulator = 0
  private raf = 0
  private last = 0
  private stepsRequested = 0
  private readonly stepCtx: TickContext = { dt: 0, tick: 0, alpha: 1, time: 0 }
  private readonly renderCtx: TickContext = { dt: 0, tick: 0, alpha: 0, time: 0 }

  constructor(
    private scheduler: Scheduler,
    public opts: LoopOptions,
  ) {}

  get dt(): number {
    return 1 / this.opts.tickRate
  }

  /** Simulate `seconds` of real time and render once. Returns ticks run. */
  advance(seconds: number): number {
    const max = this.opts.maxFrameTime ?? 0.25
    const clamped = Math.max(0, Math.min(seconds, max))
    const maxTicks = Math.max(1, this.opts.maxTicksPerFrame ?? 4)
    let ran = 0
    if (!this.paused) this.accumulator += clamped * this.timeScale
    while (this.stepsRequested > 0) {
      this.stepsRequested--
      this.step()
      ran++
    }
    let catchUp = 0
    while (this.accumulator >= this.dt && catchUp < maxTicks) {
      this.accumulator -= this.dt
      this.step()
      ran++
      catchUp++
    }
    // If we hit the per-frame tick cap, drop excess backlog so simulation catches up gracefully
    // instead of compounding lag across subsequent frames or blocking input/render.
    if (this.accumulator >= this.dt) this.accumulator = this.accumulator % this.dt
    // Frame delta is clamped too: after a long pause (hidden tab) effects and smoothing don't jump.
    const r = this.renderCtx
    r.dt = clamped
    r.tick = this.tick
    r.alpha = this.accumulator / this.dt
    r.time = this.time
    this.scheduler.run('frame', r)
    this.scheduler.run('render', r)
    return ran
  }

  /** Run one tick now, with no frame after it (a game with nothing to show it). */
  tickNow(): void {
    this.step()
  }

  /** Run exactly one tick on the next frame, even while paused (debugging). */
  stepOnce(): void {
    this.stepsRequested++
  }

  start(): void {
    if (this.raf) return
    this.last = performance.now()
    const frame = (now: number) => {
      if (!this.raf) return
      this.raf = requestAnimationFrame(frame)
      const dt = (now - this.last) / 1000
      this.last = now
      this.advance(dt)
    }
    this.raf = requestAnimationFrame(frame)
  }

  stop(): void {
    if (!this.raf) return
    cancelAnimationFrame(this.raf)
    this.raf = 0
  }

  private step(): void {
    const ctx = this.stepCtx
    ctx.dt = this.dt
    ctx.tick = this.tick
    ctx.alpha = 1
    ctx.time = this.time
    for (const phase of TICK_PHASES) this.scheduler.run(phase, ctx)
    this.tick++
    this.time += this.dt
    this.opts.onTickEnd?.()
  }
}
