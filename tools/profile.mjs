#!/usr/bin/env node
/**
 * Repeatable route profiler, transition memory tracker, and remesh burst benchmark (HEY-89 / HEY-70).
 * Reuses the engine's existing scheduler profiler, gpuStats (stats-gl), and renderer frame stats.
 *
 * Usage:
 *   npm run build && npm run profile
 *   node tools/profile.mjs --dist dist/index.html --quality medium --runs 3 --seconds 4 --out e2e-results/profile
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
    seconds: 4,
    minFrames: 5,
    maxSegmentMs: 25_000,
    timeoutMs: 240_000,
    viewport: '1280x760',
    out: 'e2e-results/profile',
    memoryLoops: 10,
    remeshEdits: 12,
    warmReload: false,
    passes: false,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    const next = () => argv[++i]
    if (a === '--dist') opts.dist = next()
    else if (a === '--quality') opts.quality = next()
    else if (a === '--runs') opts.runs = Math.max(1, Number(next()) || 3)
    else if (a === '--seconds') opts.seconds = Math.max(0.5, Number(next()) || 4)
    else if (a === '--min-frames') opts.minFrames = Math.max(1, Number(next()) || 5)
    else if (a === '--max-segment-ms') opts.maxSegmentMs = Math.max(1000, Number(next()) || 25_000)
    else if (a === '--timeout-ms') opts.timeoutMs = Math.max(10_000, Number(next()) || 240_000)
    else if (a === '--viewport') opts.viewport = next()
    else if (a === '--out') opts.out = next()
    else if (a === '--memory-loops') opts.memoryLoops = Math.max(0, Number(next()) || 0)
    else if (a === '--remesh-edits') opts.remeshEdits = Math.max(0, Number(next()) || 0)
    else if (a === '--warm-reload') opts.warmReload = true
    else if (a === '--passes') opts.passes = true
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

try {
  const context = await browser.newContext({ viewport: { width: opts.width, height: opts.height } })
  const page = await context.newPage()

  await page.route('**/*', (route) => {
    const u = route.request().url()
    return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort()
  })
  await page.addInitScript((q) => localStorage.setItem('cl-settings', JSON.stringify({ quality: q, showFps: false, dynamicResolution: false })), opts.quality)

  async function settle(place = null, extraMs = 500) {
    await page.waitForFunction(
      (p) => globalThis.game.interiors.current === p && !globalThis.game.changingPlace && globalThis.game.renderer.chunks.pending === 0,
      place,
      {
        timeout: opts.timeoutMs,
      },
    )
    if (extraMs > 0) await page.waitForTimeout(extraMs)
  }

  async function cmd(line) {
    await page.evaluate((l) => globalThis.game.devConsole.execute(l), line)
  }

  // 1. Cold boot & island startup measurement
  console.log(`[profile] boot ${opts.dist} (${opts.quality}, ${opts.width}x${opts.height})`)
  const tNav0 = Date.now()
  await page.goto(url)
  await page.waitForFunction(() => typeof globalThis.game !== 'undefined' && !!globalThis.game.sessions, null, { timeout: opts.timeoutMs })
  const bootReadyMs = Date.now() - tNav0
  console.log(`[profile] boot ready in ${bootReadyMs} ms`)

  const tCreate0 = Date.now()
  await page.evaluate(() => globalThis.game.title.create({ name: 'Профиль', player: 'Тест', seed: 7, intro: false }))
  await page.evaluate(() => globalThis.game.time.claim('crafting:lesson'))
  await settle(null, 300)
  const firstIslandSettleMs = Date.now() - tCreate0
  const coldTimeToInputMs = Date.now() - tNav0
  console.log(`[profile] first island settled in ${firstIslandSettleMs} ms (cold time-to-input: ${coldTimeToInputMs} ms)`)

  let warmReloadMs = null
  if (opts.warmReload) {
    const tWarm0 = Date.now()
    await page.evaluate(async () => {
      await globalThis.game.sessions.save()
      await globalThis.game.sessions.load(globalThis.game.sessions.session.slot)
    })
    await settle(null, 300)
    warmReloadMs = Date.now() - tWarm0
    console.log(`[profile] warm save/load settled in ${warmReloadMs} ms`)
  }

  // Ensure normal simulation (villagers:brains ON) and fixed weather/season/time
  await page.evaluate(() => {
    globalThis.game.scheduler.setEnabled('villagers:brains', true)
    globalThis.game.ui.close()
  })
  await cmd('weather clear')
  // (the date too: `seasons` on its own lasts half a minute, and the rest of the route would be in the real month)
  await cmd(`time ${new Date(await page.evaluate(() => globalThis.game.time.now().ms)).getFullYear()}-05-15`)
  await cmd('time 17:00')
  await cmd('seasons 5')
  await settle(null, 1000)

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

  async function measureSegment() {
    return page.evaluate(
      async ({ sec, minFrames, maxSegmentMs }) => {
        const g = globalThis.game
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
        const cpuSamples = []
        const callSamples = []
        const triSamples = []
        const meshedBefore = g.renderer.chunks.meshedCount
        const t0 = performance.now()
        let prev = t0

        await new Promise((done) => {
          const step = (now) => {
            const dt = now - prev
            if (dt > 0) rafIntervals.push(dt)
            prev = now
            const f = g.renderer.frameStats()
            callSamples.push(f.calls)
            triSamples.push(f.triangles)
            if (typeof g.renderer.lastCpuMs === 'number') cpuSamples.push(g.renderer.lastCpuMs)
            const elapsed = now - t0
            if ((elapsed >= sec * 1000 && rafIntervals.length >= minFrames) || elapsed >= maxSegmentMs) {
              return done()
            }
            requestAnimationFrame(step)
          }
          requestAnimationFrame(step)
        })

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
          preset: g.renderer.pipeline === 'hdr' ? 'medium+' : 'low',
          pipeline: g.renderer.pipeline,
          dynamicResolution: g.engineConfig.fx.dynamic.enabled,
          renderScale: g.renderer.governor.scale,
          viewport: { width: el.clientWidth, height: el.clientHeight },
          bufferSize: { width: g.renderer.resolution.drawn.width, height: g.renderer.resolution.drawn.height, pixelRatio: g.renderer.resolution.drawn.ratio },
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
          seconds: wallMs / 1000,
          wallMs,
          frames,
          fps: wallMs > 0 ? (frames * 1000) / wallMs : 0,
          rafMs: summarize(rafIntervals),
          hitchesOver50ms: rafIntervals.filter((x) => x > 50).length,
          cpuRenderMs: cpuSamples.length ? summarize(cpuSamples) : null,
          drawCalls: summarize(callSamples),
          triangles: summarize(triSamples),
          gpu: { supported: timed, meanMs: gpuMeanMs },
          memory: { geometries: infoMem.geometries, textures: infoMem.textures, programs: g.renderer.renderer.info.programs?.length ?? 0, jsHeapUsedMB: mem },
          systemsTotalMsPerFrame: systems.reduce((a, s) => a + s.msPerFrame, 0),
          systems: systems.slice(0, 10),
        }
      },
      { sec: opts.seconds, minFrames: opts.minFrames, maxSegmentMs: opts.maxSegmentMs },
    )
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
    await settle(null, 300)
  }

  const runs = []
  for (let r = 0; r < opts.runs; r++) {
    console.log(`[profile] run ${r + 1}/${opts.runs}: village`)
    await movePlayerTo(routeSpots.village)
    await page.evaluate((pos) => {
      const ctrl = globalThis.game.services.get('player:control')
      ctrl?.walkTo?.(Math.floor(pos.x) + 2, Math.floor(pos.z))
    }, routeSpots.village)
    const village = await measureSegment()

    console.log(`[profile] run ${r + 1}/${opts.runs}: shore`)
    await movePlayerTo(routeSpots.shore)
    const shore = await measureSegment()

    console.log(`[profile] run ${r + 1}/${opts.runs}: interior`)
    await cmd('house in')
    await settle('house:home', 300)
    const interior = await measureSegment()

    await cmd('house out')
    await settle(null, 300)
    runs.push({ run: r + 1, village, shore, interior })
  }

  // 2. N-loop transition memory retention test (island <-> house + quality switch)
  const memoryLoops = []
  if (opts.memoryLoops > 0) {
    await settle(null, 300)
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
      console.log(`[profile] memory loop ${i}/${opts.memoryLoops}`)
      await cmd('house in')
      await settle('house:home', 100)
      await cmd('house out')
      await settle(null, 100)
      memoryLoops.push({ step: `loop-${i}`, ...(await readMem()) })
    }
    console.log('[profile] quality switch memory check')
    await cmd('quality low')
    await settle(null, 200)
    memoryLoops.push({ step: 'quality-low', ...(await readMem()) })
    await cmd(`quality ${opts.quality}`)
    await settle(null, 200)
    memoryLoops.push({ step: `quality-${opts.quality}-restored`, ...(await readMem()) })
  }

  // 3. Terrain-edit remesh burst benchmark
  let remeshBurst = null
  if (opts.remeshEdits > 0) {
    console.log(`[profile] remesh burst (${opts.remeshEdits} edits)`)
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

  // 4. Optional one-variable-at-a-time render pass isolation (HEY-74)
  let passIsolation = null
  if (opts.passes) {
    console.log(`[profile] running one-variable-at-a-time pass isolation at shore (${opts.quality})`)
    await movePlayerTo(routeSpots.shore)
    await page.evaluate(() => globalThis.game.scheduler.setEnabled('villagers:brains', false))
    const defaults = await page.evaluate(() => {
      const c = globalThis.game.engineConfig
      return {
        'fx.pipeline': c.fx.pipeline,
        'style.postfx': c.style.postfx,
        'fx.ao.enabled': c.fx.ao.enabled,
        'fx.ao.halfRes': c.fx.ao.halfRes,
        'fx.smaa': c.fx.smaa,
        'fx.smaaPreset': c.fx.smaaPreset,
        'fx.msaa': c.fx.msaa,
        'fx.bloom.enabled': c.fx.bloom.enabled,
        'fx.haze.enabled': c.fx.haze.enabled,
        'fx.glass.enabled': c.fx.glass.enabled,
        'fx.gi.enabled': c.fx.gi.enabled,
        'render.shadows': c.render.shadows,
        'render.shadowMapSize': c.render.shadowMapSize,
        'render.water.reflections': c.render.water.reflections,
        'render.maxPixelRatio': c.render.maxPixelRatio,
        'fx.dynamic.enabled': false,
      }
    })
    const toggles = [
      ['baseline', {}],
      ['no_ao', { 'fx.ao.enabled': false }],
      ['ao_fullres', { 'fx.ao.halfRes': false }],
      ['no_smaa', { 'fx.smaa': false }],
      ['msaa_2', { 'fx.msaa': 2 }],
      ['no_bloom', { 'fx.bloom.enabled': false }],
      ['no_haze', { 'fx.haze.enabled': false }],
      ['no_glass', { 'fx.glass.enabled': false }],
      ['no_shadows', { 'render.shadows': false }],
      ['shadow_512', { 'render.shadowMapSize': 512 }],
      ['no_gi', { 'fx.gi.enabled': false }],
      ['no_water_refl', { 'render.water.reflections': false }],
      ['scale_0.7', { 'render.maxPixelRatio': 0.7 }],
      ['classic_postfx', { 'fx.pipeline': 'classic' }],
    ]
    const rows = []
    for (const [name, patch] of toggles) {
      await page.evaluate((cfg) => globalThis.game.config.setMany('engine', cfg), { ...defaults, ...patch })
      await page.waitForTimeout(250)
      const seg = await measureSegment()
      rows.push({
        name,
        fps: Math.round(seg.fps * 100) / 100,
        rafP50Ms: Math.round(seg.rafMs.p50 * 100) / 100,
        rafP95Ms: Math.round(seg.rafMs.p95 * 100) / 100,
        cpuRenderP50Ms: seg.cpuRenderMs ? Math.round(seg.cpuRenderMs.p50 * 100) / 100 : null,
        gpuMeanMs: seg.gpu.supported && seg.gpu.meanMs !== null ? Math.round(seg.gpu.meanMs * 100) / 100 : null,
        drawCalls: Math.round(seg.drawCalls.p50),
        triangles: Math.round(seg.triangles.p50),
        bufferSize: `${seg.bufferSize.width}x${seg.bufferSize.height}`,
      })
      console.log(
        `[profile] pass ${name}: calls=${rows[rows.length - 1].drawCalls}, tris=${rows[rows.length - 1].triangles}, gpu=${rows[rows.length - 1].gpuMeanMs ?? 'n/a'}ms, rAF p50=${rows[rows.length - 1].rafP50Ms}ms`,
      )
    }
    await page.evaluate((cfg) => {
      globalThis.game.config.setMany('engine', cfg)
      globalThis.game.scheduler.setEnabled('villagers:brains', true)
    }, defaults)
    passIsolation = rows
  }

  /** On Metal the timers count the queue too: a time longer than a frame took to come is only a ceiling. */
  function gpuText(ms, fps) {
    return `${ms > (1000 / fps) * 1.1 ? '≤ ' : ''}${ms.toFixed(2)}`
  }

  function summarizeRuns(name) {
    const segs = runs.map((r) => r[name])
    const last = segs[segs.length - 1]
    return {
      segment: name,
      runs: segs.length,
      framesMedian: Math.round(median(segs.map((s) => s.frames))),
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

  // (the build names itself in what it saves: read when all is measured)
  const gameVersion = await page.evaluate(async () => (await globalThis.game.sessions.save())?.gameVersion ?? 'unknown')
  const firstRun = runs[0]?.village
  const report = {
    meta: {
      gameVersion,
      commit,
      dist: distHtml,
      timestamp: new Date().toISOString(),
      quality: opts.quality,
      runs: opts.runs,
      secondsPerSegment: opts.seconds,
      minFrames: opts.minFrames,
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
      warmReloadMs,
    },
    summary,
    memoryLoops,
    remeshBurst,
    passIsolation,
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
    `- Warm reload: **${warmReloadMs ?? 'skipped (pass --warm-reload)'}**`,
    '',
    `## Route Summary (median across ${opts.runs} runs, ≥${opts.minFrames} frames / ${opts.seconds}s per segment)`,
    '',
    `| Segment | Frames | FPS | rAF p50 (ms) | rAF p95 (ms) | rAF max (ms) | Sys ms/f | Draw calls | Triangles | Scale | GPU |`,
    `|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|`,
    ...['village', 'shore', 'interior'].map((k) => {
      const s = summary[k]
      const gpuStr = s.gpuSupported && s.gpuMeanMs !== null ? `${gpuText(s.gpuMeanMs, s.fpsMedian)} ms` : 'unsupported'
      return `| ${k} | ${s.framesMedian} | ${s.fpsMedian} | ${s.rafP50MedianMs} | ${s.rafP95MedianMs} | ${s.rafMaxMs} | ${s.systemsTotalMedianMs.toFixed(2)} | ${s.drawCallsMedian} | ${s.trianglesMedian} | ${s.renderScaleLast} | ${gpuStr} |`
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
    ...(passIsolation
      ? [
          `## Render Pass Isolation (shore, fixed scale, one setting changed at a time)`,
          '',
          `| Variant | FPS | rAF p50 (ms) | rAF p95 (ms) | CPU render (ms) | GPU (ms) | Draw calls | Triangles | Buffer |`,
          `|---|---:|---:|---:|---:|---:|---:|---:|---|`,
          ...passIsolation.map(
            (r) =>
              `| ${r.name} | ${r.fps} | ${r.rafP50Ms} | ${r.rafP95Ms} | ${r.cpuRenderP50Ms ?? 'n/a'} | ${r.gpuMeanMs === null ? 'unsupported' : gpuText(r.gpuMeanMs, r.fps)} | ${r.drawCalls} | ${r.triangles} | ${r.bufferSize} |`,
          ),
          '',
        ]
      : []),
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
  console.log(`Profile saved to ${outDir}/report.{json,md}`)
} finally {
  await browser.close()
}
