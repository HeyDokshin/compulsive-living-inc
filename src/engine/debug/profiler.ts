import type { Game } from '../Game'
import type { SystemCost } from '../loop/Scheduler'
import { canvasSize, gpuRendererInfo, memoryStats } from '../render/renderStats'
import { deviceInfo, loadUserSettings, resolveQuality } from '../session/settings'
import type { Season } from '../time/calendar'
import { GAME_VERSION } from '../version'

export interface MetricSummary {
  count: number
  min: number
  mean: number
  p50: number
  p95: number
  p99: number
  max: number
}

export interface ProfileReport {
  version: string
  preset: string
  configuredQuality: string
  pipeline: string
  dynamicResolution: boolean
  renderScale: number
  viewport: { width: number; height: number }
  bufferSize: { width: number; height: number; pixelRatio: number }
  gpuRenderer: string
  space: string | null
  time: { dayIndex: number; hour: number; season: Season }
  entities: number
  chunks: { active: number; triangles: number; pending: number; meshedBefore: number; meshedAfter: number; meshedDelta: number }
  seconds: number
  wallMs: number
  frames: number
  fps: number
  rafMs: MetricSummary
  hitchesOver50ms: number
  cpuRenderMs: MetricSummary
  drawCalls: MetricSummary
  triangles: MetricSummary
  gpu: { supported: boolean; meanMs: number | null }
  memory: { geometries: number; textures: number; programs: number; jsHeapUsedMB: number | null }
  systemsTotalMsPerFrame: number
  systems: SystemCost[]
  presetDetails: {
    hdr: boolean
    aoEnabled: boolean
    aoHalfRes: boolean
    aoQuality: string
    bloom: boolean
    haze: boolean
    smaa: boolean
    msaa: number
    waterReflections: boolean
    shadows: boolean
    softShadows: boolean
    shadowMapSize: number
    vegetationDensity: number
    fur: boolean
    fabric: boolean
    furShells: number
    maxPixels: number
    maxPixelRatio: number
  }
}

/** Linear-interpolated percentile over a pre-sorted ascending array (`p` in `0..1`). */
export function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0
  if (sorted.length === 1) return sorted[0]!
  const clamped = Math.max(0, Math.min(1, p))
  const idx = (sorted.length - 1) * clamped
  const lo = Math.floor(idx)
  const hi = Math.ceil(idx)
  const frac = idx - lo
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * frac
}

/** Summarize an unsorted sample array into min, mean, p50, p95, p99, and max. */
export function summarizeNumbers(values: readonly number[]): MetricSummary {
  if (!values.length) return { count: 0, min: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 }
  const sorted = [...values].sort((a, b) => a - b)
  let sum = 0
  for (let i = 0; i < sorted.length; i++) sum += sorted[i]!
  return {
    count: sorted.length,
    min: sorted[0]!,
    mean: sum / sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    p99: percentile(sorted, 0.99),
    max: sorted[sorted.length - 1]!,
  }
}

interface ChromePerformanceMemory {
  usedJSHeapSize?: number
}

function readJsHeapUsedMB(): number | null {
  const mem = (performance as Performance & { memory?: ChromePerformanceMemory }).memory
  if (!mem || typeof mem.usedJSHeapSize !== 'number') return null
  return Math.round((mem.usedJSHeapSize / (1024 * 1024)) * 100) / 100
}

/**
 * Sample frame pacing, scheduler timings, draw calls, triangles, dynamic-resolution scale,
 * memory counters, and GPU timer averages (when supported) over `seconds`.
 */
export async function runProfile(game: Game, opts: { seconds?: number; top?: number } = {}): Promise<ProfileReport> {
  const seconds = Math.max(0.1, opts.seconds ?? 5)
  const top = Math.max(1, opts.top ?? 15)
  const gpu = game.renderer.gpu
  const unwatch = gpu.watch()
  gpu.restart()
  game.scheduler.startProfile()

  const rafIntervals: number[] = []
  const cpuSamples: number[] = []
  const callSamples: number[] = []
  const triSamples: number[] = []
  const meshedBefore = game.renderer.chunks.meshedCount

  const t0 = performance.now()
  let prev = t0
  let stop = false
  let rafId = 0

  const sampleLoop = (now: number) => {
    if (stop) return
    const dt = now - prev
    if (dt > 0) rafIntervals.push(dt)
    prev = now
    const f = game.renderer.frameStats()
    callSamples.push(f.calls)
    triSamples.push(f.triangles)
    cpuSamples.push(game.renderer.lastCpuMs)
    rafId = requestAnimationFrame(sampleLoop)
  }
  rafId = requestAnimationFrame(sampleLoop)

  try {
    await new Promise((done) => setTimeout(done, seconds * 1000))
  } finally {
    stop = true
    cancelAnimationFrame(rafId)
  }

  const wallMs = performance.now() - t0
  const { frames, systems } = game.scheduler.stopProfile()
  const timed = gpu.supported
  const gpuMeanMs = timed ? gpu.gpuMs : null
  unwatch()

  const settings = loadUserSettings()
  const resolved = resolveQuality(settings, deviceInfo(game))
  const size = canvasSize(game.renderer.renderer, game.renderer.governor.scale)
  const chunkStats = game.renderer.chunks.stats()
  const meshedAfter = game.renderer.chunks.meshedCount
  const now = game.time.now()
  const cfg = game.engineConfig
  const rafSummary = summarizeNumbers(rafIntervals)
  let hitchesOver50ms = 0
  for (const ms of rafIntervals) if (ms > 50) hitchesOver50ms++

  return {
    version: GAME_VERSION,
    preset: resolved,
    configuredQuality: settings.quality,
    pipeline: game.renderer.pipeline,
    dynamicResolution: cfg.fx.dynamic.enabled,
    renderScale: size.renderScale,
    viewport: { width: size.cssWidth, height: size.cssHeight },
    bufferSize: { width: size.bufferWidth, height: size.bufferHeight, pixelRatio: size.pixelRatio },
    gpuRenderer: gpuRendererInfo(game.renderer.renderer),
    space: game.interiors.current,
    time: { dayIndex: now.dayIndex, hour: Math.round(now.hour * 100) / 100, season: now.season },
    entities: game.entities.world.entities.length,
    chunks: {
      active: chunkStats.chunks,
      triangles: chunkStats.triangles,
      pending: game.renderer.chunks.pending,
      meshedBefore,
      meshedAfter,
      meshedDelta: meshedAfter - meshedBefore,
    },
    seconds,
    wallMs,
    frames,
    fps: wallMs > 0 ? (frames * 1000) / wallMs : 0,
    rafMs: rafSummary,
    hitchesOver50ms,
    cpuRenderMs: summarizeNumbers(cpuSamples),
    drawCalls: summarizeNumbers(callSamples),
    triangles: summarizeNumbers(triSamples),
    gpu: { supported: timed, meanMs: gpuMeanMs },
    memory: { ...memoryStats(game.renderer.renderer), jsHeapUsedMB: readJsHeapUsedMB() },
    systemsTotalMsPerFrame: systems.reduce((a, s) => a + s.msPerFrame, 0),
    systems: systems.slice(0, top),
    presetDetails: {
      hdr: game.renderer.pipeline === 'hdr',
      aoEnabled: cfg.fx.ao.enabled,
      aoHalfRes: cfg.fx.ao.halfRes,
      aoQuality: cfg.fx.ao.quality,
      bloom: cfg.fx.bloom.enabled,
      haze: cfg.fx.haze.enabled,
      smaa: cfg.fx.smaa,
      msaa: cfg.fx.msaa,
      waterReflections: cfg.render.water.reflections,
      shadows: cfg.render.shadows,
      softShadows: cfg.render.softShadows,
      shadowMapSize: cfg.render.shadowMapSize,
      vegetationDensity: cfg.render.vegetation.density,
      fur: cfg.render.characters.fur,
      fabric: cfg.render.characters.fabric,
      furShells: cfg.render.characters.maxShells,
      maxPixels: cfg.render.maxPixels,
      maxPixelRatio: cfg.render.maxPixelRatio,
    },
  }
}

/** Human-readable formatting for the in-game `profile` console command. */
export function formatProfileReport(r: ProfileReport): string {
  const lines = r.systems.map((s) => `${s.msPerFrame.toFixed(2).padStart(7)} ms  ${s.phase.padEnd(10)} ${s.id}`)
  return [
    `${r.frames} frames in ${(r.wallMs / 1000).toFixed(1)} s (${r.fps.toFixed(1)} fps, p50=${r.rafMs.p50.toFixed(2)} ms, p95=${r.rafMs.p95.toFixed(2)} ms); systems ${r.systemsTotalMsPerFrame.toFixed(2)} ms/frame; draw calls p50=${Math.round(r.drawCalls.p50)}, triangles p50=${Math.round(r.triangles.p50)}; scale=${r.renderScale.toFixed(2)} (${r.preset}/${r.pipeline})`,
    r.gpu.supported && r.gpu.meanMs !== null
      ? `GPU ${r.gpu.meanMs.toFixed(2)} ms/frame (stats-gl, all passes)`
      : 'GPU: timer queries not supported on this browser/device',
    ...lines,
  ].join('\n')
}
