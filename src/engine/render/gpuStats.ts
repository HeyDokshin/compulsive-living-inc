import Stats from 'stats-gl'
import { FRAME_PASSES } from './FrameCost'
import { PassTimer, type PassTimes } from './passTimer'

/**
 * What a frame costs the GPU: a timer query around the whole frame, and around each pass for who asks
 * (`passTimer.ts`); a small panel of FPS, CPU and GPU milliseconds by `stats-gl` (`debug.showGpu`); and the times by pass for the
 * `profile` command. Measured only while something asks for it — the queries cost a little themselves — and
 * dropped without waiting for the GPU when nothing does. Where the browser has no timer queries (Safari,
 * software GL) the GPU reads 0 and `supported` is false.
 */
export class GpuStats {
  private stats: Stats | null = null
  private users = 0
  private splitters = 0
  private shown = false
  /** Told by the frame's counter which pass is drawn (`meterPasses`). */
  readonly passes: PassTimer

  constructor(gl: WebGL2RenderingContext) {
    this.passes = new PassTimer(gl, FRAME_PASSES.length)
  }

  /**
   * Measure while the returned function hasn't been called (the panel, dynamic resolution and `profile` each hold
   * one). `byPass`: the passes as well as the whole frame.
   */
  watch(byPass = false): () => void {
    this.users++
    if (byPass) this.splitters++
    this.passes.byPass = this.splitters > 0
    if (!this.stats) {
      // the panel is not given the GL context: its own query around the frame could not be open with ours
      this.stats = new Stats({ trackGPU: true, trackHz: false, logsPerSecond: 4, samplesLog: 40, horizontal: true, precision: 2 })
      this.passes.start()
      this.place()
    }
    let done = false
    return () => {
      if (done) return
      done = true
      if (byPass) this.splitters--
      this.passes.byPass = this.splitters > 0
      if (--this.users > 0) return
      this.passes.stop()
      this.stats?.dom.remove()
      this.stats?.dispose()
      this.stats = null
    }
  }

  /** Show the panel (top left, over the game). */
  set panel(show: boolean) {
    this.shown = show
    this.place()
  }

  /** Can this browser time the GPU? (known while something measures) */
  get supported(): boolean {
    return this.passes.supported
  }

  /** The GPU's milliseconds per frame, averaged over the last second or so (0 if not measured). */
  get gpuMs(): number {
    return this.passes.meanMs
  }

  /** Forget what was measured so far (a `profile` run takes only its own frames). */
  restart(): void {
    this.passes.restart()
  }

  /** The frames measured since `watch` or `restart`: the GPU's milliseconds of each, whole and by pass. */
  read(): PassTimes {
    return this.passes.read()
  }

  private weighing: ((gpuMs: number) => void) | null = null
  private wait: () => void = () => {}

  /** Of the next frame, tell how long the GPU was still at it after the script was done. The page waits for it (`wait`), and before it for what was drawn earlier. */
  weigh(wait: () => void, tell: (gpuMs: number) => void): void {
    this.wait = wait
    this.weighing = tell
  }

  begin(): void {
    if (this.weighing) this.wait()
    if (!this.stats) return
    this.stats.begin()
    this.passes.begin(SCENE)
  }

  end(): void {
    if (this.weighing) {
      const tell = this.weighing
      this.weighing = null
      const from = performance.now()
      this.wait()
      tell(performance.now() - from)
    }
    if (!this.stats) return
    this.passes.end()
    // the panel draws what it is handed as the frame's GPU time
    ;(this.stats as unknown as { totalGpuDuration: number }).totalGpuDuration = this.passes.lastMs
    this.stats.end()
    this.stats.update()
  }

  private place(): void {
    const s = this.stats
    if (!s) return
    if (!this.shown) return void s.dom.remove()
    const el = s.dom
    el.style.position = 'fixed'
    el.style.left = '8px'
    el.style.top = '8px'
    el.style.zIndex = '50'
    el.style.pointerEvents = 'none'
    if (!el.isConnected) document.body.appendChild(el)
  }
}

/** What is drawn before a pass is named counts as the scene (as in `FrameCost`). */
const SCENE = FRAME_PASSES.indexOf('scene')
