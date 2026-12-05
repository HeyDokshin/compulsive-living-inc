import Stats from 'stats-gl'

/**
 * What a frame costs the GPU, measured by `stats-gl` with a timer query around the whole frame (all
 * passes): a small panel of FPS, CPU and GPU milliseconds (`debug.showGpu`), and the GPU time for the
 * `profile` command. Made only while something asks for it — the queries cost a little themselves.
 * Where the browser has no timer queries (Safari, software GL) the GPU reads 0 and `supported` is false.
 */
export class GpuStats {
  private stats: Stats | null = null
  private users = 0
  private shown = false

  constructor(private gl: WebGL2RenderingContext) {}

  /** Measure while the returned function hasn't been called (the panel and `profile` each hold one). */
  watch(): () => void {
    this.users++
    if (!this.stats) {
      this.stats = new Stats({ trackGPU: true, trackHz: false, logsPerSecond: 4, samplesLog: 40, horizontal: true, precision: 2 })
      void this.stats.init(this.gl)
      this.place()
    }
    let done = false
    return () => {
      if (done) return
      done = true
      if (--this.users > 0) return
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

  /** Can this browser time the GPU? (known once a frame has been measured) */
  get supported(): boolean {
    return !!this.stats?.ext
  }

  /** The GPU's milliseconds per frame, averaged over the last second or so (0 if not measured). */
  get gpuMs(): number {
    const logs = this.stats?.averageGpu.logs
    if (!logs?.length) return 0
    let sum = 0
    for (const v of logs) sum += v
    return sum / logs.length
  }

  /** Forget what was measured so far (a `profile` run averages only its own frames). */
  restart(): void {
    if (this.stats) this.stats.averageGpu.logs.length = 0
  }

  begin(): void {
    this.stats?.begin()
  }

  end(): void {
    if (!this.stats) return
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
