import type { Game } from '../Game'
import type { SystemCost } from '../loop/Scheduler'
import { FRAME_PASSES, type FramePass } from '../render/FrameCost'
import { megabytes } from '../render/gpuMemory'
import type { PassTimes } from '../render/passTimer'
import { canvasInfo, canvasSize, gpuRendererInfo, memoryStats, sceneMemory, targetInfo, type BufferInfo } from '../render/renderStats'
import { deviceInfo, loadUserSettings, resolveQuality } from '../session/settings'
import type { Season } from '../time/calendar'
import type { RenderTarget } from 'three'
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

/**
 * The GPU's time: `ok` — measured; `unsupported` — the browser has no timer queries (Safari, software GL);
 * `no-answer` — it has them, but no frame was answered during the run (the numbers are absent, not zero);
 * `overread` — they read longer than the frames took to come, which no GPU can do frame after frame: on Metal
 * (Chrome on a Mac) an answer counts the frames before it that are still being drawn. The numbers are a ceiling.
 */
export interface GpuTimes {
  supported: boolean
  status: 'ok' | 'unsupported' | 'no-answer' | 'overread'
  /** Frames answered. */
  frames: number
  meanMs: number | null
  /** The whole frame, milliseconds. */
  frameMs: MetricSummary | null
  /**
   * `ok` — the passes are timed; `overlap` — this GPU's queries overlap (Metal), so a pass cannot be told from
   * the ones before it and no times are given; `no-answer` — there is nothing to give.
   */
  passStatus: 'ok' | 'overlap' | 'no-answer'
  passes: Record<FramePass, MetricSummary> | null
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
  gpu: GpuTimes
  /** What the frame is drawn into: the canvas and every render target used during the run. */
  buffers: BufferInfo[]
  /** Estimates from sizes and formats (the driver's own numbers are not given to a page). */
  memoryEstimateMB: { buffers: number; textures: number; geometry: number; total: number }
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

/** Passes that add up to more than this many times the frame were not timed apart. */
const OVERLAP = 1.5

/** GPU time on average this many times the time between frames is more than the timers' own error. */
const OVERREAD = 1.1

/** The GPU's part of the report from the frames the timers answered; `intervalMs` — from one frame to the next, on average. */
export function gpuReport(supported: boolean, times: PassTimes, intervalMs = Infinity): GpuTimes {
  if (!supported || !times.frames)
    return { supported, status: supported ? 'no-answer' : 'unsupported', frames: 0, meanMs: null, frameMs: null, passStatus: 'no-answer', passes: null }
  const frameMs = summarizeNumbers(times.total)
  const status = frameMs.mean > intervalMs * OVERREAD ? 'overread' : 'ok'
  const whole = { supported, status, frames: times.frames, meanMs: frameMs.mean, frameMs } as const
  const sums = (times.passes[0] ?? []).map((_, i) => times.passes.reduce((sum, p) => sum + p[i]!, 0))
  if (!sums.length) return { ...whole, passStatus: 'no-answer', passes: null }
  if (summarizeNumbers(sums).p50 > frameMs.p50 * OVERLAP) return { ...whole, passStatus: 'overlap', passes: null }
  const passes = {} as Record<FramePass, MetricSummary>
  FRAME_PASSES.forEach((name, i) => (passes[name] = summarizeNumbers(times.passes[i] ?? [])))
  return { ...whole, passStatus: 'ok', passes }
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
  const unwatch = gpu.watch(true)
  gpu.restart()
  const drawnInto = (game.renderer.cost.targets = new Set())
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
  // read before the timers are let go: stopping drops what is not answered yet, without waiting for it
  const rafSummary = summarizeNumbers(rafIntervals)
  const gpuTimes = gpuReport(gpu.supported, gpu.read(), rafSummary.mean)
  unwatch()
  game.renderer.cost.targets = null
  const buffers = [canvasInfo(game.renderer.renderer)]
  const sunShadow = game.renderer.sun.shadow.map
  for (const target of drawnInto) buffers.push(targetInfo(target as RenderTarget, target === sunShadow ? 'shadow.sun' : undefined))
  const scene = sceneMemory(game.renderer.scene)
  const estimate = { buffers: 0, textures: megabytes(scene.textureBytes), geometry: megabytes(scene.geometryBytes), total: 0 }
  for (const b of buffers) estimate.buffers += b.mb
  estimate.buffers = Math.round(estimate.buffers * 100) / 100
  estimate.total = Math.round((estimate.buffers + estimate.textures + estimate.geometry) * 100) / 100

  const settings = loadUserSettings()
  const resolved = resolveQuality(settings, deviceInfo(game))
  const size = canvasSize(game.renderer.renderer, game.renderer.resolution.drawn, game.renderer.governor.scale)
  const chunkStats = game.renderer.chunks.stats()
  const meshedAfter = game.renderer.chunks.meshedCount
  const now = game.time.now()
  const cfg = game.engineConfig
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
    gpu: gpuTimes,
    buffers: largestFirst(buffers),
    memoryEstimateMB: estimate,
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
    gpuLine(r.gpu),
    buffersLine(r),
    `textures ≈ ${r.memoryEstimateMB.textures.toFixed(1)} MB, geometry ≈ ${r.memoryEstimateMB.geometry.toFixed(1)} MB (estimates from sizes and formats)`,
    ...lines,
  ].join('\n')
}

function gpuLine(gpu: GpuTimes): string {
  if (!gpu.supported) return 'GPU: timer queries not supported on this browser/device'
  if (!gpu.frameMs) return 'GPU: timer queries gave no answer during the run'
  const p50 = gpu.frameMs.p50.toFixed(2)
  const p95 = gpu.frameMs.p95.toFixed(2)
  const frame =
    gpu.status === 'overread'
      ? `GPU at most p50 ${p50} ms, p95 ${p95} ms over ${gpu.frames} frames (longer than the frames took: this GPU's timers count its queue too)`
      : `GPU p50=${p50} ms, p95=${p95} ms over ${gpu.frames} frames`
  if (!gpu.passes)
    return `${frame} · by pass: ${gpu.passStatus === 'overlap' ? 'cannot be told apart, timer queries overlap on this GPU' : 'no answer during the run'}`
  const passes = FRAME_PASSES.map((name) => `${name} ${gpu.passes![name].p50.toFixed(2)} / ${gpu.passes![name].p95.toFixed(2)}`)
  return `${frame} · by pass, p50 / p95: ${passes.join(' · ')}`
}

/** Buffers the text names one by one; the rest are summed (`--json` lists them all). */
const BUFFERS_NAMED = 6

function buffersLine(r: ProfileReport): string {
  const all = largestFirst(r.buffers)
  const rest = all.slice(BUFFERS_NAMED)
  let restMb = 0
  for (const b of rest) restMb += b.mb
  const more = rest.length ? `, and ${rest.length} more ${restMb.toFixed(1)} MB` : ''
  return `buffers ≈ ${r.memoryEstimateMB.buffers.toFixed(1)} MB in ${all.length}: ${all.slice(0, BUFFERS_NAMED).map(bufferText).join(', ')}${more}`
}

const largestFirst = (buffers: BufferInfo[]): BufferInfo[] => [...buffers].sort((a, b) => b.mb - a.mb)

const bufferText = (b: BufferInfo): string => `${b.name} ${b.width}×${b.height} ${b.format}${b.samples ? ` ×${b.samples}` : ''} ${b.mb.toFixed(1)} MB`
