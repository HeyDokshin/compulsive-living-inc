#!/usr/bin/env node
/**
 * Repeatable route profiler, transition memory tracker, and remesh burst benchmark (HEY-89 / HEY-70).
 * Reuses the engine's existing scheduler profiler, gpuStats (stats-gl), and renderer frame stats.
 *
 * Usage:
 *   npm run build && npm run profile
 *   node tools/profile.mjs --dist dist/index.html --quality medium --runs 3 --seconds 3 --out e2e-results/profile
 */
import { chromium } from '@playwright/test'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

function parseArgs(argv) {
  const opts = {
    dist: 'dist/index.html',
    quality: 'medium',
    runs: 3,
    seconds: 3,
    viewport: '1280x760',
    out: 'e2e-results/profile',
    memoryLoops: 10,
    remeshEdits: 12,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--dist') opts.dist = next()
    else if (a === '--quality') opts.quality = next()
    else if (a === '--runs') opts.runs = Math.max(1, Number(next()) || 3)
    else if (a === '--seconds') opts.seconds = Math.max(0.5, Number(next()) || 3)
    else if (a === '--viewport') opts.viewport = next()
    else if (a === '--out') opts.out = next()
    else if (a === '--memory-loops') opts.memoryLoops = Math.max(0, Number(next()) || 0)
    else if (a === '--remesh-edits') opts.remeshEdits = Math.max(0, Number(next()) || 0)
  }
  const [vw, vh] = opts.viewport.split('x').map(Number)
  opts.width = vw > 0 ? vw : 1280
  opts.height = vh > 0 ? vh : 760
  return opts
}

const opts = parseArgs(process.argv.slice(2))
const distHtml = resolve(opts.dist)
if (!existsSync(distHtml)) {
  console.error(`Build artifact not found: ${distHtml} — run \`npm run build\` first.`)
  process.exit(1)
}
const outDir = resolve(opts.out)
mkdirSync(outDir, { recursive: true })

let commit = 'unknown'
try {
  commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
} catch {
  // ignore outside git
}

async function launchBrowser() {
  const gpuArgs = ['--enable-webgl', '--ignore-gpu-blocklist']
  const swArgs = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox']
  const candidates = [
    () => chromium.launch({ channel: 'chrome', headless: true, args: gpuArgs }),
    () => chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: swArgs }),
    () => chromium.launch({ headless: true, args: swArgs }),
  ]
  let lastErr
  for (const fn of candidates) {
    try {
      return await fn()
    } catch (e) {
      lastErr = e
    }
  }
  throw lastErr
}

function median(values) {
  if (!values.length) return 0
  const s = [...values].sort((a, b) => a - b)
  const mid = Math.floor(s.length / 2)
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2
}

const url = pathToFileURL(distHtml).href + '?test'
const browser = await launchBrowser()
const context = await browser.newContext({ viewport: { width: opts.width, height: opts.height } })
const page = await context.newPage()

await page.route('**/*', (route) => {
  const u = route.request().url()
  return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort()
})
await page.addInitScript((q) => localStorage.setItem('cl-settings', JSON.stringify({ quality: q, showFps: false, dynamicResolution: true })), opts.quality)

async function settle(place = null, extraMs = 700) {
  await page.waitForFunction(
    (p) => globalThis.game.interiors.current === p && !globalThis.game.changingPlace && globalThis.game.renderer.chunks.pending === 0,
    place,
    {
      timeout: 180_000,
    },
  )
  if (extraMs > 0) await page.waitForTimeout(extraMs)
}

async function cmd(line) {
  await page.evaluate((l) => globalThis.game.devConsole.execute(l), line)
}

// 1. Cold boot & island startup measurement
const tNav0 = Date.now()
await page.goto(url)
await page.waitForFunction(() => typeof globalThis.game !== 'undefined' && !!globalThis.game.sessions, null, { timeout: 180_000 })
const bootReadyMs = Date.now() - tNav0

const tCreate0 = Date.now()
await page.evaluate(() => globalThis.game.title.create({ name: 'Профиль', player: 'Тест', seed: 7, intro: false }))
await page.evaluate(() => globalThis.game.time.claim('crafting:lesson'))
await settle(null, 300)
const firstIslandSettleMs = Date.now() - tCreate0
const coldTimeToInputMs = Date.now() - tNav0

// Warm island creation timing (second create in same session)
const tWarm0 = Date.now()
await page.evaluate(() => globalThis.game.title.create({ name: 'Профиль2', player: 'Тест', seed: 7, intro: false }))
await page.evaluate(() => globalThis.game.time.claim('crafting:lesson'))
await settle(null, 300)
const warmIslandMs = Date.now() - tWarm0

// Ensure normal simulation (villagers:brains ON) and fixed weather/season/time
await page.evaluate(() => {
  globalThis.game.scheduler.setEnabled('villagers:brains', true)
  globalThis.game.ui.close()
})
await cmd('weather clear')
await cmd('time 17:00')
await cmd('seasons 5')
await settle(null, 1500) // Warm up

// Locate deterministic route points on seed 7
const routeSpots = await page.evaluate(() => {
  const g = globalThis.game
  const w = g.world
  const p = [...g.entities.world.with('player', 'transform')][0].transform
  const village = { x: p.x, y: p.y, z: p.z }
  let shore = { ...village }
  let best = Infinity
  for (let z = 12; z < w.voxels.sizeZ - 12; z++) {
    for (let x = 12; x < w.voxels.sizeX - 12; x++) {
      const y = w.surfaceY(x, z)
      const top = y > 0 ? w.getBlock(x, y - 1, z) : ''
      if (top !== 'core:grass' && top !== 'core:sand') continue
      let water = 0
      for (let dz = -4; dz <= 4; dz++) {
        for (let dx = -4; dx <= 4; dx++) {
          const ny = w.surfaceY(x + dx, z + dz)
          if (w.getBlock(x + dx, ny, z + dz) === 'core:water' || w.getBlock(x + dx, y - 1, z + dz) === 'core:water') water++
        }
      }
      if (water >= 8) {
        const d = Math.hypot(x - village.x, z - village.z)
        if (d < best) {
          best = d
          shore = { x: x + 0.5, y, z: z + 0.5 }
        }
      }
    }
  }
  return { village, shore }
})

async function measureSegment(seconds) {
  return page.evaluate(async (sec) => {
    const g = globalThis.game
    if (typeof g.profileRun === 'function') {
      return await g.profileRun({ seconds: sec, top: 10 })
    }
    // Baseline compatibility path for unmodified build without game.profileRun()
    const pct = (sorted, p) => {
      if (!sorted.length) return 0
      if (sorted.length === 1) return sorted[0]
      const idx = (sorted.length - 1) * p
      const lo = Math.floor(idx)
      const hi = Math.ceil(idx)
      return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
    }
    const summarize = (vals) => {
      if (!vals.length) return { count: 0, min: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0 }
      const s = [...vals].sort((a, b) => a - b)
      const sum = s.reduce((a, b) => a + b, 0)
      return { count: s.length, min: s[0], mean: sum / s.length, p50: pct(s, 0.5), p95: pct(s, 0.95), p99: pct(s, 0.99), max: s[s.length - 1] }
    }
    const gpu = g.renderer.gpu
    const unwatch = gpu.watch()
    gpu.restart()
    g.scheduler.startProfile()
    const rafIntervals = []
    const callSamples = []
    const triSamples = []
    const meshedBefore = g.renderer.chunks.meshedCount
    const t0 = performance.now()
    let prev = t0
    let stop = false
    let rafId = 0
    const loop = (now) => {
      if (stop) return
      const dt = now - prev
      if (dt > 0) rafIntervals.push(dt)
      prev = now
      const f = g.renderer.frameStats()
      callSamples.push(f.calls)
      triSamples.push(f.triangles)
      rafId = requestAnimationFrame(loop)
    }
    rafId = requestAnimationFrame(loop)
    await new Promise((r) => setTimeout(r, sec * 1000))
    stop = true
    cancelAnimationFrame(rafId)
    const wallMs = performance.now() - t0
    const { frames, systems } = g.scheduler.stopProfile()
    const timed = gpu.supported
    const gpuMeanMs = timed ? gpu.gpuMs : null
    unwatch()
    let gpuRenderer = 'unknown'
    try {
      const gl = g.renderer.renderer.getContext()
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      gpuRenderer = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    } catch {}
    const mem = performance.memory?.usedJSHeapSize ? Math.round((performance.memory.usedJSHeapSize / (1024 * 1024)) * 100) / 100 : null
    const infoMem = g.renderer.renderer.info.memory
    const el = g.renderer.renderer.domElement
    return {
      version: '0.54.0-baseline',
      preset: g.renderer.pipeline === 'hdr' ? 'medium+' : 'low',
      pipeline: g.renderer.pipeline,
      dynamicResolution: g.engineConfig.fx.dynamic.enabled,
      renderScale: g.renderer.governor.scale,
      viewport: { width: el.clientWidth, height: el.clientHeight },
      bufferSize: { width: el.width, height: el.height, pixelRatio: g.renderer.renderer.getPixelRatio() },
      gpuRenderer,
      space: g.interiors.current,
      entities: g.entities.world.entities.length,
      chunks: {
        active: g.renderer.chunks.stats().chunks,
        triangles: g.renderer.chunks.stats().triangles,
        pending: g.renderer.chunks.pending,
        meshedBefore,
        meshedAfter: g.renderer.chunks.meshedCount,
        meshedDelta: g.renderer.chunks.meshedCount - meshedBefore,
      },
      seconds: sec,
      wallMs,
      frames,
      fps: wallMs > 0 ? (frames * 1000) / wallMs : 0,
      rafMs: summarize(rafIntervals),
      hitchesOver50ms: rafIntervals.filter((x) => x > 50).length,
      cpuRenderMs: null,
      drawCalls: summarize(callSamples),
      triangles: summarize(triSamples),
      gpu: { supported: timed, meanMs: gpuMeanMs },
      memory: { geometries: infoMem.geometries, textures: infoMem.textures, programs: g.renderer.renderer.info.programs?.length ?? 0, jsHeapUsedMB: mem },
      systemsTotalMsPerFrame: systems.reduce((a, s) => a + s.msPerFrame, 0),
      systems: systems.slice(0, 10),
    }
  }, seconds)
}

async function movePlayerTo(spot) {
  await page.evaluate((pos) => {
    const g = globalThis.game
    const pl = [...g.entities.world.with('player', 'transform')][0]
    if (!pl) return
    pl.transform.x = pos.x
    pl.transform.y = g.world.surfaceY(Math.floor(pos.x), Math.floor(pos.z))
    pl.transform.z = pos.z
    g.renderer.iso.target.set(pl.transform.x, pl.transform.y + g.engineConfig.camera.focusHeight, pl.transform.z)
  }, spot)
  await settle(null, 500)
}

const runs = []
for (let r = 0; r < opts.runs; r++) {
  // Village
  await movePlayerTo(routeSpots.village)
  // Trigger a gentle local walk during village measurement
  await page.evaluate((pos) => {
    const ctrl = globalThis.game.services.get('player:control')
    ctrl?.walkTo?.(Math.floor(pos.x) + 2, Math.floor(pos.z))
  }, routeSpots.village)
  const village = await measureSegment(opts.seconds)

  // Shore
  await movePlayerTo(routeSpots.shore)
  const shore = await measureSegment(opts.seconds)

  // Interior
  await cmd('house in')
  await settle('house:home', 600)
  const interior = await measureSegment(opts.seconds)

  await cmd('house out')
  await settle(null, 400)
  runs.push({ run: r + 1, village, shore, interior })
}

// 2. 10-loop transition memory retention test (island <-> house)
const memoryLoops = []
if (opts.memoryLoops > 0) {
  await settle(null, 500)
  const readMem = () =>
    page.evaluate(() => {
      const g = globalThis.game
      const m = g.renderer.renderer.info.memory
      const heap = performance.memory?.usedJSHeapSize ? Math.round((performance.memory.usedJSHeapSize / (1024 * 1024)) * 100) / 100 : null
      return { geometries: m.geometries, textures: m.textures, programs: g.renderer.renderer.info.programs?.length ?? 0, jsHeapUsedMB: heap }
    })
  const startMem = await readMem()
  memoryLoops.push({ step: 'baseline', ...startMem })
  for (let i = 1; i <= opts.memoryLoops; i++) {
    await cmd('house in')
    await settle('house:home', 150)
    await cmd('house out')
    await settle(null, 150)
    memoryLoops.push({ step: `loop-${i}`, ...(await readMem()) })
  }
  // Quality switch check: medium -> low -> medium
  await cmd('quality low')
  await settle(null, 300)
  memoryLoops.push({ step: 'quality-low', ...(await readMem()) })
  await cmd(`quality ${opts.quality}`)
  await settle(null, 300)
  memoryLoops.push({ step: `quality-${opts.quality}-restored`, ...(await readMem()) })
}

// 3. Remesh edit burst benchmark
let remeshBurst = null
if (opts.remeshEdits > 0) {
  await movePlayerTo(routeSpots.shore)
  remeshBurst = await page.evaluate(
    async ({ spot, edits }) => {
      const g = globalThis.game
      const bx = Math.floor(spot.x)
      const bz = Math.floor(spot.z)
      const rafIntervals = []
      let prev = performance.now()
      let stop = false
      let rafId = 0
      const loop = (now) => {
        if (stop) return
        const dt = now - prev
        if (dt > 0) rafIntervals.push(dt)
        prev = now
        rafId = requestAnimationFrame(loop)
      }
      rafId = requestAnimationFrame(loop)

      const meshedBefore = g.renderer.chunks.meshedCount
      const t0 = performance.now()
      for (let i = 0; i < edits; i++) {
        const x = bx + ((i % 4) - 1) * 8
        const z = bz + Math.floor(i / 4) * 8
        const y = Math.max(2, g.world.surfaceY(x, z) - 1)
        g.world.setBlock(x, y, z, 'core:air')
      }
      await new Promise((done) => {
        const poll = () => {
          if (g.renderer.chunks.pending === 0) return done()
          requestAnimationFrame(poll)
        }
        requestAnimationFrame(poll)
      })
      const durationMs = performance.now() - t0
      stop = true
      cancelAnimationFrame(rafId)
      const sorted = [...rafIntervals].sort((a, b) => a - b)
      const pct = (p) => {
        if (!sorted.length) return 0
        const idx = (sorted.length - 1) * p
        const lo = Math.floor(idx)
        const hi = Math.ceil(idx)
        return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo)
      }
      const poolStats = typeof g.renderer.mesher?.stats === 'function' ? g.renderer.mesher.stats() : null
      return {
        edits,
        chunksMeshed: g.renderer.chunks.meshedCount - meshedBefore,
        totalMs: Math.round(durationMs * 100) / 100,
        rafCount: rafIntervals.length,
        rafP50Ms: Math.round(pct(0.5) * 100) / 100,
        rafP95Ms: Math.round(pct(0.95) * 100) / 100,
        rafMaxMs: Math.round((sorted[sorted.length - 1] ?? 0) * 100) / 100,
        poolStats,
      }
    },
    { spot: routeSpots.shore, edits: opts.remeshEdits },
  )
}

function summarizeRuns(name) {
  const segs = runs.map((r) => r[name])
  const last = segs[segs.length - 1]
  return {
    segment: name,
    runs: segs.length,
    fpsMedian: Math.round(median(segs.map((s) => s.fps)) * 100) / 100,
    rafP50MedianMs: Math.round(median(segs.map((s) => s.rafMs.p50)) * 100) / 100,
    rafP95MedianMs: Math.round(median(segs.map((s) => s.rafMs.p95)) * 100) / 100,
    rafMaxMs: Math.round(Math.max(...segs.map((s) => s.rafMs.max)) * 100) / 100,
    cpuRenderP50MedianMs: last.cpuRenderMs ? Math.round(median(segs.map((s) => s.cpuRenderMs.p50)) * 100) / 100 : null,
    systemsTotalMedianMs: Math.round(median(segs.map((s) => s.systemsTotalMsPerFrame)) * 100) / 100,
    drawCallsMedian: Math.round(median(segs.map((s) => s.drawCalls.p50))),
    trianglesMedian: Math.round(median(segs.map((s) => s.triangles.p50))),
    renderScaleLast: last.renderScale,
    gpuSupported: last.gpu.supported,
    gpuMeanMs: last.gpu.meanMs,
    topSystems: last.systems.slice(0, 6),
  }
}

const summary = {
  village: summarizeRuns('village'),
  shore: summarizeRuns('shore'),
  interior: summarizeRuns('interior'),
}

const firstRun = runs[0]?.village
const report = {
  meta: {
    commit,
    dist: distHtml,
    timestamp: new Date().toISOString(),
    quality: opts.quality,
    runs: opts.runs,
    secondsPerSegment: opts.seconds,
    viewport: `${opts.width}x${opts.height}`,
    bufferSize: firstRun?.bufferSize ?? null,
    pipeline: firstRun?.pipeline ?? null,
    gpuRenderer: firstRun?.gpuRenderer ?? 'unknown',
    seed: 7,
    simulation: 'normal (villagers:brains enabled)',
    weather: 'clear',
    time: '17:00',
    month: 5,
    note: firstRun?.gpuRenderer?.match(/swiftshader|llvmpipe/i)
      ? 'Software WebGL renderer (VM); not representative of Apple M1 GPU timing.'
      : 'Hardware/OS WebGL renderer.',
  },
  startup: {
    bootReadyMs,
    firstIslandSettleMs,
    coldTimeToInputMs,
    warmIslandMs,
  },
  summary,
  memoryLoops,
  remeshBurst,
  runs,
}

writeFileSync(resolve(outDir, 'report.json'), JSON.stringify(report, null, 2))

const md = [
  `# Performance Profile Report`,
  '',
  `- **Commit:** \`${commit}\``,
  `- **Preset:** \`${opts.quality}\` (pipeline: \`${report.meta.pipeline}\`)`,
  `- **Viewport:** \`${report.meta.viewport}\` (buffer: \`${report.meta.bufferSize ? `${report.meta.bufferSize.width}x${report.meta.bufferSize.height} @dpr=${report.meta.bufferSize.pixelRatio}` : 'n/a'}\`)`,
  `- **WebGL Renderer:** \`${report.meta.gpuRenderer}\``,
  `- **Simulation:** ${report.meta.simulation} · seed=${report.meta.seed} · ${report.meta.weather} · ${report.meta.time}`,
  `- **Note:** ${report.meta.note}`,
  '',
  `## Startup`,
  `- Boot ready: **${bootReadyMs} ms**`,
  `- First island settle: **${firstIslandSettleMs} ms**`,
  `- Cold time to input: **${coldTimeToInputMs} ms**`,
  `- Warm new island: **${warmIslandMs} ms**`,
  '',
  `## Route Summary (median across ${opts.runs} runs, ${opts.seconds}s/segment)`,
  '',
  `| Segment | FPS | rAF p50 (ms) | rAF p95 (ms) | rAF max (ms) | Sys ms/f | Draw calls | Triangles | Scale | GPU |`,
  `|---|---:|---:|---:|---:|---:|---:|---:|---:|---|`,
  ...['village', 'shore', 'interior'].map((k) => {
    const s = summary[k]
    const gpuStr = s.gpuSupported && s.gpuMeanMs !== null ? `${s.gpuMeanMs.toFixed(2)} ms` : 'unsupported'
    return `| ${k} | ${s.fpsMedian} | ${s.rafP50MedianMs} | ${s.rafP95MedianMs} | ${s.rafMaxMs} | ${s.systemsTotalMedianMs.toFixed(2)} | ${s.drawCallsMedian} | ${s.trianglesMedian} | ${s.renderScaleLast} | ${gpuStr} |`
  }),
  '',
  `## Memory Retention (${opts.memoryLoops} island ↔ house loops + quality switch)`,
  '',
  ...(memoryLoops.length
    ? [
        `| Step | Geometries | Textures | Programs | JS Heap (MB) |`,
        `|---|---:|---:|---:|---:|`,
        ...memoryLoops.map((m) => `| ${m.step} | ${m.geometries} | ${m.textures} | ${m.programs} | ${m.jsHeapUsedMB ?? 'n/a'} |`),
      ]
    : ['Skipped.']),
  '',
  `## Terrain Remesh Burst (${opts.remeshEdits} block edits)`,
  '',
  remeshBurst
    ? `- Chunks meshed: **${remeshBurst.chunksMeshed}** in **${remeshBurst.totalMs} ms** (rAF p50=${remeshBurst.rafP50Ms} ms, p95=${remeshBurst.rafP95Ms} ms, max=${remeshBurst.rafMaxMs} ms)`
    : 'Skipped.',
  '',
  `## Apple M1 Medium Hardware Capture Checklist (HEY-89 / HEY-70)`,
  '',
  `- [ ] Run \`npm run build && npm run profile -- --quality medium --runs 3\` on the target Apple M1 MacBook (record M1 chip, RAM, macOS version, browser/WebKit version, display scale).`,
  `- [ ] Verify normal simulation (\`villagers:brains\` enabled), Medium preset preserved (HDR, half-res Performance AO, bloom, haze, water reflections, simple 1024px shadows, 0.6 vegetation density, fabric, 8 fur shells, maxPixelRatio 1.5, maxPixels 2.5).`,
  `- [ ] Confirm sustained 60 FPS (≤16.7 ms average, p95, dynamic-resolution scale reported; Low fallback does not count as pass).`,
  '',
  `## Mobile / Phone Follow-On Checklist (separate from M1 laptop target)`,
  '',
  `- [ ] Run fixed village → shore → interior route on target iPhone / Android device over USB/remote devtools at default device preset (\`medium\` or \`low\`).`,
  `- [ ] Record device model, OS, Safari/Chrome version, viewport/DPR, thermal/battery state, p50/p95 frame time, and dynamic-resolution scale.`,
  '',
].join('\n')

writeFileSync(resolve(outDir, 'report.md'), md)
await browser.close()
console.log(`Profile saved to ${outDir}/report.{json,md}`)
