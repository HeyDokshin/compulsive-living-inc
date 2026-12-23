/**
 * What a frame cost, by pass: the shadow maps, the scene itself, the full-screen passes (sky, effects) and the
 * glass of the interface. The whole is what `renderer.info` counted; this says where it went, so a frame that
 * got dearer shows which pass did it. No three.js here: it reads two running counters.
 */
export const FRAME_PASSES = ['shadows', 'scene', 'post', 'glass'] as const
export type FramePass = (typeof FRAME_PASSES)[number]

export interface PassCost {
  calls: number
  triangles: number
}
export type FrameCostReport = PassCost & { passes: Record<FramePass, PassCost> }

/** The running counters of the drawing (`WebGLRenderer.info.render`). */
export interface DrawCounters {
  calls: number
  triangles: number
}

export class FrameCost {
  /** Calls and triangles of the frame being drawn, two numbers a pass. */
  private now = new Int32Array(FRAME_PASSES.length * 2)
  /** The same of the last whole frame. */
  private last = new Int32Array(FRAME_PASSES.length * 2)
  private pass = 1
  private calls = 0
  private triangles = 0
  private open = false
  /** While set, every draw goes to this pass, whatever is drawn (the glass draws scenes of its own). */
  only: FramePass | null = null
  /** While set, what the frames are drawn into is noted here (the canvas itself is not). */
  targets: Set<object> | null = null

  constructor(
    private counters: DrawCounters,
    /** Told the pass of every draw, to time the GPU by pass. */
    private timer: PassListener | null = null,
  ) {}

  /** A frame starts (the counters were just reset). What is drawn before a pass is named counts as the scene. */
  begin(): void {
    this.now.fill(0)
    this.pass = 1
    this.calls = this.counters.calls
    this.triangles = this.counters.triangles
    this.open = true
  }

  /**
   * What was drawn since the last switch goes to the pass that was on; `pass` is on from here. Returns the pass
   * that was on, to go back to it (passes nest: the shadows are drawn inside the scene's). Between frames (icons,
   * pictures) nothing is counted. `drawing` is false when a whole render is over and nothing is drawn until the
   * next one: the timer is not told, so two full-screen passes in a row are timed as one run.
   */
  enter(pass: FramePass, drawing = true): FramePass {
    const was = FRAME_PASSES[this.pass]!
    if (!this.open) return was
    this.settle()
    this.pass = FRAME_PASSES.indexOf(this.only ?? pass)
    if (drawing) this.timer?.pass(this.pass)
    return was
  }

  /** The frame draws into `target` from here. */
  into(target: object | null): void {
    if (this.open && target) this.targets?.add(target)
  }

  /** The frame is drawn: its numbers are the ones `read` gives until the next one ends. */
  end(): void {
    if (!this.open) return
    this.settle()
    this.last.set(this.now)
    this.open = false
  }

  /** The last whole frame (a new object: for the debug panel and tests, not for every frame). */
  read(): FrameCostReport {
    const passes = {} as Record<FramePass, PassCost>
    let calls = 0
    let triangles = 0
    FRAME_PASSES.forEach((name, i) => {
      passes[name] = { calls: this.last[i * 2]!, triangles: this.last[i * 2 + 1]! }
      calls += passes[name].calls
      triangles += passes[name].triangles
    })
    return { calls, triangles, passes }
  }

  private settle(): void {
    const { calls, triangles } = this.counters
    this.now[this.pass * 2]! += calls - this.calls
    this.now[this.pass * 2 + 1]! += triangles - this.triangles
    this.calls = calls
    this.triangles = triangles
  }
}

/** Hears which pass (its place in `FRAME_PASSES`) is drawn from now on. */
export interface PassListener {
  pass(index: number): void
}

/** What `meterPasses` needs of a `WebGLRenderer`: its counters and the calls every draw goes through. */
export interface MeteredRenderer<S, C> {
  info: { render: DrawCounters }
  render(scene: S, camera: C): void
  setRenderTarget?(target: object | null, face?: number, mip?: number): void
  shadowMap: { render(lights: never[], scene: never, camera: never): void }
}

/**
 * Count a renderer's frames by pass. Every draw goes through `render` (the scene, and each full-screen pass
 * with a scene of its own) and the shadow maps through `shadowMap.render` inside it, so the two are wrapped
 * once, here: nothing else in the engine has to say which pass it is.
 */
export function meterPasses<S, C>(renderer: MeteredRenderer<S, C>, scene: S, timer: PassListener | null = null): FrameCost {
  const cost = new FrameCost(renderer.info.render, timer)
  /** Renders running, one inside another. */
  let depth = 0
  const draw = renderer.render.bind(renderer)
  renderer.render = (s, camera) => {
    const was = cost.enter(s === scene ? 'scene' : 'post')
    depth++
    draw(s, camera)
    cost.enter(was, --depth > 0)
  }
  const shadows = renderer.shadowMap.render.bind(renderer.shadowMap)
  renderer.shadowMap.render = (lights, s, camera) => {
    const was = cost.enter('shadows')
    depth++
    shadows(lights, s, camera)
    cost.enter(was, --depth > 0)
  }
  const bind = renderer.setRenderTarget?.bind(renderer)
  if (bind)
    renderer.setRenderTarget = (target, face, mip) => {
      cost.into(target)
      bind(target, face, mip)
    }
  return cost
}
