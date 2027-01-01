/**
 * Visual comparison shots (`npm run shots`, task 0.7 in docs/08-master-plan.md & HEY-90):
 * opens the built game (default: Medium shipping preset) and saves fixed-camera PNGs + manifest.json
 * for visual inspection against docs/concepts/. Optional --measure checks runtime settings and records GPU and frame statistics.
 *
 * Usage:
 *   npm run build && npm run shots
 *   node tools/shots.mjs --quality ultra --measure --volume --dpr 2 --only forest,shop-night
 *   node tools/shots.mjs --quality ultra --measure --living --cloud-offset 32 --only sky-fair,cloud-ground
 *   node tools/shots.mjs --quality medium --out e2e-results/shots
 *   node tools/shots.mjs --nodes sky,leaves --out e2e-results/nodes (families of materials drawn by nodes, `render.nodes`)
 *   node tools/shots.mjs --set webgpu --out e2e-results/before      (then tools/shots-diff.mjs before after)
 */
import { chromium } from '@playwright/test'
import { execSync } from 'node:child_process'
import { mkdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { still } from './stillClock.mjs'

/** Scenes taken together. `webgpu`: one or two of every family of shaders, looked at after each step of the move (HEY-261). */
const SETS = {
  webgpu: [
    '03-spring-wide',
    '05-summer-shore',
    '09-human-outfits',
    '10-interior-house',
    '20-museum-golden',
    '22-museum-blizzard',
    '23-museum-fog',
    '40-house-3-night',
    '43-hud-snow',
    'fish-float',
    'materials-row',
    'museum-fish',
    'night-fireflies',
    'rain-memory-village-1-rain',
    'seasons-grove-autumn',
    'seasons-grove-close',
    'shop-night',
    'sky-fair',
    'snow-footprints',
  ],
}
import { ROWS, ROW_REACH, STEP, castRow } from './castRows.mjs'
import { BEFORE, SCENES, picturesOf } from './castScenes.mjs'
import { PLACES } from './castPlaces.mjs'
import { installStage } from './castStage.mjs'
import { bodiless } from './shotBodies.mjs'
import { unknownNames } from './shotNames.mjs'

function parseArgs(argv) {
  const opts = {
    dist: 'dist/index.html',
    quality: 'medium',
    out: 'e2e-results/shots',
    viewport: '1280x760',
    timeoutMs: 240_000,
    only: null,
  }
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--dist') opts.dist = argv[++i]
    else if (a === '--without') opts.without = argv[++i]
    else if (a === '--cloud-offset') opts.cloudOffset = Number(argv[++i])
    else if (a === '--layers') opts.layers = true
    else if (a === '--living') opts.living = true
    else if (a === '--volume') opts.volume = true
    else if (a === '--dpr') opts.dpr = Number(argv[++i])
    else if (a === '--orbit') opts.orbit = true
    else if (a === '--measure') opts.measure = true
    else if (a === '--quality') opts.quality = argv[++i]
    else if (a === '--out') opts.out = argv[++i]
    else if (a === '--viewport') opts.viewport = argv[++i]
    else if (a === '--timeout-ms') opts.timeoutMs = Math.max(10_000, Number(argv[++i]) || 240_000)
    else if (a === '--only')
      opts.only = new Set(
        argv[++i]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      )
    else if (a === '--nodes') opts.nodes = argv[++i].split(',')
    else if (a === '--set') {
      const names = SETS[argv[++i]]
      if (!names) throw new Error(`there is no such set, only ${Object.keys(SETS).join(', ')}`)
      opts.only = new Set([...(opts.only ?? []), ...names])
    } else if (!a.startsWith('-')) opts.out = a
  }
  const [w, h] = opts.viewport.split('x').map(Number)
  opts.width = w > 0 ? w : 1280
  opts.height = h > 0 ? h : 760
  return opts
}

const opts = parseArgs(process.argv.slice(2))
if (opts.orbit) opts.measure = true
// Two runs of one build are the same pictures: the page has a clock of its own. What is measured needs the real one.
const steady = !opts.measure && !opts.volume && !opts.living
if (opts.layers && (!opts.living || opts.without === 'clouds')) throw new Error('--layers requires --living with clouds')
if (opts.cloudOffset !== undefined && (!opts.living || !Number.isFinite(opts.cloudOffset))) throw new Error('--cloud-offset requires --living and a number')
if (opts.dpr !== undefined && !(opts.dpr > 0 && opts.dpr <= 3)) throw new Error('Expected --dpr in (0, 3]')
if ((opts.volume || opts.living) && opts.quality !== 'ultra') throw new Error('--volume and --living require --quality ultra')
const listed = [...Object.keys(ROWS), ...[SCENES, PLACES].flatMap((all) => Object.entries(all).flatMap(([name, scene]) => [name, ...picturesOf(name, scene)]))]
const strangers = unknownNames(opts.only ?? [], readFileSync(new URL(import.meta.url), 'utf8') + listed.map((name) => `'${name}'`))
if (strangers.length) {
  console.error(`[shots] no such pictures: ${strangers.join(', ')} (their names are in tools/shots.mjs and tools/cast*.mjs)`)
  process.exit(1)
}
const want = (name) => !opts.only || opts.only.has(name)
/** A scene of which several pictures are taken, one after another: any of their names brings them all. */
const wantAny = (name, more) => [name, ...more.map((end) => `${name}-${end}`)].some(want)
const outDir = resolve(opts.out)
mkdirSync(outDir, { recursive: true })

const distHtml = resolve(opts.dist)
if (!existsSync(distHtml)) {
  console.error(`Build artifact not found: ${distHtml} — run \`npm run build\` first.`)
  process.exit(1)
}
if (opts.without && (!opts.living || !['leaves', 'water', 'volume', 'clouds'].includes(opts.without)))
  throw new Error('--without requires --living and a feature name')
const url =
  pathToFileURL(distHtml).href +
  (opts.living ? '?test&living=1' : opts.volume ? '?test&volume=1' : '?test') +
  (opts.without ? '&' + opts.without + '=0' : '') +
  (opts.layers ? '&clouds=layers' : '')

// (of the build in the repository: another one was made of who knows what)
let commit = 'unknown'
try {
  if (opts.dist === 'dist/index.html') commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()
} catch {
  // ignore
}

async function launch() {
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

/** So long a character's file is waited for (ms): one that cannot be read never comes. */
const BODIES_MS = 90_000

const browser = await launch()
try {
  const context = await browser.newContext({ timezoneId: 'UTC', deviceScaleFactor: opts.dpr, viewport: { width: opts.width, height: opts.height } })
  const page = await context.newPage()
  if (steady) await still(page)

  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' && /shader|webgl/i.test(msg.text())) errors.push(msg.text())
  })
  // Block external network requests (weather APIs) so shots are deterministic and instant.
  await page.route('**/*', (route) => {
    const u = route.request().url()
    return u.startsWith('file:') || u.startsWith('data:') || u.startsWith('blob:') ? route.continue() : route.abort()
  })
  // A gamepad plugged in here (a stick that drifts) would walk the player and turn the camera.
  await page.addInitScript(() => {
    navigator.getGamepads = () => []
  })
  await page.addInitScript(
    ({ quality, fixed }) =>
      localStorage.setItem(
        'cl-settings',
        JSON.stringify({
          quality,
          showFps: false,
          ...(fixed && { dynamicResolution: false }),
        }),
      ),
    { quality: opts.quality, fixed: steady || opts.measure },
  )

  console.log(`[shots] boot ${opts.dist} (${opts.quality}, ${opts.width}x${opts.height})`)
  await page.goto(url)
  await page.waitForFunction(() => typeof globalThis.game !== 'undefined' && !!globalThis.game.sessions, null, { timeout: opts.timeoutMs })
  if (opts.measure || opts.volume || opts.living)
    await page.evaluate(() => {
      const r = globalThis.game.renderer
      r.renderer.debug.checkShaderErrors = true
      const end = r.gpu.end.bind(r.gpu)
      r.gpu.end = () => {
        end()
        r.drawnFrames = (r.drawnFrames ?? 0) + 1
      }
    })
  if (opts.cloudOffset !== undefined)
    await page.evaluate((offset) => {
      const r = globalThis.game.renderer
      const begin = r.gpu.begin.bind(r.gpu)
      r.gpu.begin = () => {
        r.uniforms.gi.uCloudAt.value.set(offset, offset * 0.35)
        begin()
      }
    }, opts.cloudOffset)
  await page.evaluate(() => globalThis.game.title.create({ name: 'Снимки', player: 'Герой', seed: 7, intro: false }))
  // (once the island is there: the game reads its settings as it starts; and not waited for, the clock would go on for it, and the game be another one than without nodes)
  if (opts.nodes)
    await page.evaluate((families) => {
      globalThis.game.config.setMany('engine', Object.fromEntries(families.map((family) => [`render.nodes.${family}`, true])))
    }, opts.nodes)
  await page.evaluate(() => globalThis.game.time.claim('crafting:lesson'))
  await page.evaluate(() => globalThis.game.scheduler.setEnabled('villagers:brains', false))

  /** Everybody in the picture has their body: their files are read when they are first seen, which takes seconds here. */
  async function everybody() {
    // (whoever was put there just now is in the scene from the next frames on)
    await page.evaluate(async () => {
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    })
    const until = Date.now() + BODIES_MS
    let waiting = await page.evaluate(bodiless)
    while (waiting.length && Date.now() < until) {
      await page.waitForTimeout(250)
      waiting = await page.evaluate(bodiless)
    }
    if (waiting.length) console.warn(`[shots] !!! WITHOUT A BODY after ${BODIES_MS / 1000} s, the next picture lacks them: ${waiting.join(', ')}`)
  }

  async function settle(ms = 900, place = null) {
    await page.waitForFunction(
      (p) => globalThis.game.interiors.current === p && !globalThis.game.changingPlace && globalThis.game.renderer.chunks.pending === 0,
      place,
      {
        timeout: opts.timeoutMs,
      },
    )
    await everybody()
    await page.waitForTimeout(ms)
  }

  async function cmd(line) {
    await page.evaluate((l) => globalThis.game.devConsole.execute(l), line)
  }

  await settle(1200)
  /** Are they drawn by nodes still? (pictures of the wrong thing would agree all too well) */
  const byNodes = async () => {
    const families = opts.nodes ?? []
    const missing = await page.evaluate((all) => all.filter((family) => !globalThis.game.renderer.lighting.nodes.kitFor(family)), families)
    if (missing.length) throw new Error(`--nodes: not drawn by nodes: ${missing.join(', ')}`)
  }
  await byNodes()
  await page.evaluate(() => globalThis.game.ui.close())
  if (steady) await page.evaluate(() => globalThis.stillClock.started())
  await page.evaluate(installStage)

  // Find deterministic landmarks on seed 7: player spawn, nearest shore, nearest tree, house.
  const skyViews = ['sky-clear', 'sky-fair', 'sky-cloudy', 'sky-dawn', 'sky-sunset', 'sky-wind']
  const needCoast = !!opts.only && (want('coast') || want('night-sea-glow') || skyViews.some(want))
  const spots = await page.evaluate(
    ({ findCoast, rowReach }) => {
      const g = globalThis.game
      const w = g.world
      const p = [...g.entities.world.with('player', 'transform')][0].transform
      const player = { x: p.x, y: p.y, z: p.z }

      const sizeX = w.voxels.sizeX
      const sizeZ = w.voxels.sizeZ
      let shore = { ...player }
      let bestShore = Infinity
      let oceanBeach = { ...player }
      let bestBeach = Infinity
      for (let z = 12; z < sizeZ - 12; z++) {
        for (let x = 12; x < sizeX - 12; x++) {
          const y = w.surfaceY(x, z)
          const top = y > 0 ? w.getBlock(x, y - 1, z) : ''
          if (top === 'core:grass') {
            let hasWater = false
            let hasSand = false
            for (let dz = -4; dz <= 4; dz++) {
              for (let dx = -4; dx <= 4; dx++) {
                const ny = w.surfaceY(x + dx, z + dz)
                const nb = w.getBlock(x + dx, ny, z + dz)
                const nt = ny > 0 ? w.getBlock(x + dx, ny - 1, z + dz) : ''
                if (nb === 'core:water' || w.getBlock(x + dx, y - 1, z + dz) === 'core:water') hasWater = true
                if (nt === 'core:sand') hasSand = true
              }
            }
            if (hasWater && hasSand) {
              const d = Math.hypot(x - player.x, z - player.z)
              if (d < bestShore) {
                bestShore = d
                shore = { x: x + 0.5, y, z: z + 0.5 }
              }
            }
          } else if (top === 'core:sand') {
            let waterCells = 0
            for (let dz = -4; dz <= 4; dz++) {
              for (let dx = -4; dx <= 4; dx++) {
                const ny = w.surfaceY(x + dx, z + dz)
                if (w.getBlock(x + dx, ny, z + dz) === 'core:water' || w.getBlock(x + dx, y - 1, z + dz) === 'core:water') waterCells++
              }
            }
            if (waterCells >= 14) {
              const d = Math.hypot(x - player.x, z - player.z)
              if (d < bestBeach) {
                bestBeach = d
                oceanBeach = { x: x + 0.5, y, z: z + 0.5 }
              }
            }
          }
        }
      }

      let tree = { ...player }
      let bestTree = Infinity
      for (const e of g.entities.world.with('tree', 'transform')) {
        const t = e.transform
        const d = Math.hypot(t.x - shore.x, t.z - shore.z)
        if (d > 2 && d < bestTree) {
          bestTree = d
          tree = { x: t.x, y: t.y, z: t.z }
        }
      }

      let house = { ...player }
      // the player's own house (the neighbours' homes are as big now)
      for (const e of g.entities.world.with('home', 'transform')) {
        house = { x: e.transform.x, y: e.transform.y, z: e.transform.z + 2.5 }
        break
      }

      // A stage for low close-ups: level open lawn, so no terrace stands between the camera and who is on it
      // (the place one starts at lies right under one).
      const blocked = (x, z) => !!g.blockers.at(x, z)
      let stage = null
      let bestStage = Infinity
      for (let z = 12; z < sizeZ - 20; z++) {
        for (let x = 12; x < sizeX - 12; x++) {
          const d = Math.hypot(x - player.x, z - player.z)
          if (d >= bestStage) continue
          const y = w.surfaceY(x, z)
          let open = w.getBlock(x, y - 1, z) === 'core:grass'
          for (let dz = -2; open && dz <= 9; dz++) {
            for (let dx = -5; open && dx <= 5; dx++) {
              const h = w.surfaceY(x + dx, z + dz)
              const near = dz <= 1 && Math.abs(dx) <= 3
              if (h > y || (near && h !== y) || blocked(x + dx, z + dz)) open = false
            }
          }
          if (open) {
            bestStage = d
            stage = { x: x + 0.5, y, z: z + 0.5 }
          }
        }
      }

      // The sea: water joined to the edge of the map (a river's bank has sand too).
      const isWater = (x, z) => w.getBlock(x, w.surfaceY(x, z), z) === 'core:water'
      const sea = new Uint8Array(sizeX * sizeZ)
      const queue = []
      const flood = (x, z) => {
        if (x < 0 || z < 0 || x >= sizeX || z >= sizeZ || sea[x + z * sizeX] || !isWater(x, z)) return
        sea[x + z * sizeX] = 1
        queue.push(x, z)
      }
      for (let x = 0; x < sizeX; x++) (flood(x, 0), flood(x, sizeZ - 1))
      for (let z = 0; z < sizeZ; z++) (flood(0, z), flood(sizeX - 1, z))
      for (let q = 0; q < queue.length; q += 2) {
        const x = queue[q]
        const z = queue[q + 1]
        ;(flood(x + 1, z), flood(x - 1, z), flood(x, z + 1), flood(x, z - 1))
      }

      const hall = [...g.entities.world.with('blocker', 'transform')].find((e) => e.name === 'Музей')
      const museum = hall ? { x: hall.transform.x + 3, y: 0, z: hall.transform.z + hall.blocker.d / 2 + 4 } : { ...player }

      // where the land meets the open sea, nearest to the museum: much water around, sand or grass underfoot
      let seaShore = null
      let bestSea = Infinity
      for (let z = 8; z < sizeZ - 8; z++) {
        for (let x = 8; x < sizeX - 8; x++) {
          const d = Math.hypot(x - museum.x, z - museum.z)
          if (d >= bestSea || isWater(x, z) || blocked(x, z)) continue
          let open = 0
          for (let dz = -6; dz <= 6; dz++)
            for (let dx = -6; dx <= 6; dx++) open += sea[Math.max(0, Math.min(sizeX - 1, x + dx)) + Math.max(0, Math.min(sizeZ - 1, z + dz)) * sizeX]
          if (open >= 60) {
            bestSea = d
            seaShore = { x: x + 0.5, y: w.surfaceY(x, z), z: z + 0.5 }
          }
        }
      }
      if (!stage || !seaShore || !hall) throw new Error(`shots: no place for ${!stage ? 'the stage' : !hall ? 'the museum' : 'the sea'} on this island`)

      // Look inland over open water toward the player on the nearest unobstructed beach.
      let coast,
        closestCoast = Infinity
      if (findCoast)
        for (let z = 8; z < sizeZ - 8; z++)
          for (let x = 8; x < sizeX - 8; x++) {
            const distance = (x - museum.x) ** 2 + (z - museum.z) ** 2
            if (distance >= closestCoast || isWater(x, z) || blocked(x, z)) continue
            const y = w.surfaceY(x, z)
            if (w.getBlock(x, y - 1, z) !== 'core:sand') continue
            for (const [dx, dz] of [
              [1, 0],
              [-1, 0],
              [0, -1],
              [0, 1],
            ]) {
              if (![1, 2, 3, 4, 5].every((i) => sea[x + i * dx + (z + i * dz) * sizeX])) continue
              const shoreView = { pos: { x: x + 0.5, y, z: z + 0.5 }, view: [(Math.atan2(dx, dz) * 180) / Math.PI, 19, dx * 1.4, 0, dz * 1.4] }
              if (
                distance < closestCoast &&
                [-2, -1, 0, 1, 2].every((k) => [2, 3, 4, 5, 6].every((i) => sea[x + i * dx + k * dz + (z + i * dz - k * dx) * sizeX]))
              ) {
                coast = shoreView
                closestCoast = distance
              }
            }
          }
      const named = (name) => {
        const e = [...g.entities.world.with('blocker', 'transform')].find((e) => e.name === name)
        return e ? { x: e.transform.x, y: 0, z: e.transform.z + e.blocker.d / 2 + 1.2 } : { ...player }
      }
      const stall = named('Лавка Тоши')
      // The zones the pilot left out: the thickest of the forest, a lawn under a terrace, a river's bank, the village's edge.
      const trees = [...g.entities.world.with('tree', 'transform')].map((e) => e.transform)
      const free = (x, z) => w.getBlock(x, w.surfaceY(x, z) - 1, z) === 'core:grass' && !blocked(x, z)
      const best = (score) => {
        let at = null
        let top = -Infinity
        for (let z = 14; z < sizeZ - 14; z++)
          for (let x = 14; x < sizeX - 14; x++) {
            if (!free(x, z)) continue
            const s = score(x, z)
            if (s > top) ((top = s), (at = { x: x + 0.5, y: 0, z: z + 0.5 }))
          }
        return at ?? { ...player }
      }
      const far = (x, z, p) => Math.hypot(x - p.x, z - p.z)
      const around = (x, z, r, is) => {
        let n = 0
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (is(x + dx, z + dz)) n++
        return n
      }
      const forest = best((x, z) => trees.reduce((n, t) => n + (far(x, z, t) < 8 ? 1 : 0), 0) - far(x, z, house) * 0.001)
      const terrace = best((x, z) => {
        const y = w.surfaceY(x, z)
        return (
          Math.min(
            12,
            around(x, z - 3, 3, (a, b) => w.surfaceY(a, b) > y + 1),
          ) -
          far(x, z, house) * 0.1
        )
      })
      // for the rows of characters: grass on one level, with nothing on it, as far as the longest row reaches to any side
      const clearAt = (x, z, y) => around(x, z, rowReach, (a, b) => w.surfaceY(a, b) === y && free(a, b))
      const lawn = best((x, z) => {
        const y = w.surfaceY(x, z)
        return clearAt(x, z, y) - far(x, z, stage) * 0.05
      })
      lawn.y = w.surfaceY(Math.floor(lawn.x), Math.floor(lawn.z))
      // (the best there is may still have something on it)
      lawn.taken = (2 * rowReach + 1) ** 2 - clearAt(Math.floor(lawn.x), Math.floor(lawn.z), lawn.y)
      const river = best((x, z) => {
        const d = far(x, z, museum)
        return d > 60
          ? -d
          : Math.min(
              24,
              around(x, z, 4, (a, b) => isWater(a, b) && !sea[a + b * sizeX]),
            ) -
              d * 0.1
      })
      const village = best((x, z) => -Math.abs(far(x, z, house) - 11) - far(x, z, museum) * -0.05)
      return { coast, player, shore, oceanBeach, tree, house, stage, seaShore, museum, forest, terrace, river, village, stall, lawn }
    },
    // Skip the beach search for the standard gallery.
    { findCoast: needCoast, rowReach: ROW_REACH },
  )
  if (needCoast && !spots.coast) throw new Error('No open coastline on seed 7')

  const manifestShots = []

  /** Where one stands by each kind of water. */
  const waterBanks = () =>
    page.evaluate(() => {
      const g = globalThis.game
      const w = g.world
      const kind = g.services.get('terrain:water').kindAt
      const best = {}
      // a bank with the most of that water near it (a river: far from the sea; its mouth: both near)
      for (let z = 8; z < w.voxels.sizeZ - 8; z++)
        for (let x = 8; x < w.voxels.sizeX - 8; x++) {
          if (kind(x, z)) continue
          const n = { sea: 0, river: 0, pond: 0 }
          for (let dz = -4; dz <= 4; dz++) for (let dx = -4; dx <= 4; dx++) n[kind(x + dx, z + dz)]++
          const score = { pond: n.pond - n.river - n.sea, river: n.sea ? 0 : n.river, mouth: Math.min(n.sea, n.river * 2) }
          for (const k in score) if (score[k] > (best[k]?.score ?? 0)) best[k] = { score: score[k], x: x + 0.5, y: w.surfaceY(x, z), z: z + 0.5 }
        }
      return best
    })

  async function recordShot(name, meta) {
    const metrics =
      opts.measure || opts.volume || opts.living
        ? await page.evaluate(
            async (orbit) => {
              const {
                renderer: r,
                engineConfig: { fx, render },
              } = globalThis.game
              const stop = r.gpu.watch()
              try {
                const times = [],
                  gpu = []
                const yaw = r.iso.shot.yaw
                let last, firstFrame, startTime, wallStart
                for (let i = 0; i < (orbit ? 390 : 210); ++i) {
                  if (orbit) r.iso.shot.yaw = yaw + 18 * Math.sin((2 * Math.PI * (i - 29)) / 360)
                  const now = await new Promise(requestAnimationFrame)
                  if (i === 29) {
                    firstFrame = r.drawnFrames
                    startTime = now
                    wallStart = performance.now()
                  }
                  if (i >= 30) {
                    times.push(now - last)
                    if (r.gpu.supported && r.gpu.gpuMs > 0) gpu.push(r.gpu.gpuMs)
                  }
                  last = now
                }
                const percentile = (a, p) => (a.length ? +a.sort((x, y) => x - y)[Math.floor(p * a.length)].toFixed(2) : null)
                const haze = r.hdr?.haze?.uniforms
                const canvas = r.renderer.domElement
                const gl = r.renderer.getContext()
                return {
                  cssWidth: canvas.clientWidth,
                  cssHeight: canvas.clientHeight,
                  bufferWidth: r.resolution.drawn.width,
                  bufferHeight: r.resolution.drawn.height,
                  pixelRatio: r.resolution.drawn.ratio,
                  renderScale: r.governor.scale,
                  wallFps: +(((r.drawnFrames - firstFrame) * 1000) / (performance.now() - wallStart)).toFixed(2),
                  drawnFps: +(((r.drawnFrames - firstFrame) * 1000) / (last - startTime)).toFixed(2),
                  orbit,
                  cloudMode: fx.sky.cloudMode,
                  cloudCover: r.cloudCover,
                  cloudStrength: r.clouds,
                  cloudDrift: r.uniforms.gi.uCloudAt.value.toArray(),
                  cloudActive: r.sky.clouded,
                  cloudBase: r.uniforms.cloud.uCloudBase.value,
                  cloudSlope: r.uniforms.cloud.uCloudSlope.value.toArray(),
                  foliageLight: render.vegetation.foliageLight,
                  sceneReflections: render.water.sceneReflections,
                  camera: [r.iso.viewYaw, r.iso.viewPitch],
                  renderer: String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)),
                  memory: { ...r.renderer.info.memory, programs: r.renderer.info.programs?.length ?? 0 },
                  frameMedianMs: percentile(times, 0.5),
                  frameP95Ms: percentile(times, 0.95),
                  gpuMedianMs: percentile(gpu, 0.5),
                  dynamic: fx.dynamic.enabled,
                  shadow: r.sun.shadow.map?.width,
                  maxPixels: render.maxPixels,
                  fxSamples: r.hdr?.sceneTarget.samples,
                  smaa: fx.smaaPreset,
                  aoHalf: fx.ao.halfRes,
                  ao: fx.ao.quality,
                  lampRadius: haze?.get('lampSphere')?.value.w,
                  volume: fx.haze.volume,
                  ready: haze?.get('volumeReady')?.value,
                  strength: haze?.get('shaftStrength')?.value,
                }
              } finally {
                stop()
              }
            },
            Boolean(opts.orbit && ['coast', 'rays', 'leaves', ...skyViews].includes(name)),
          )
        : null
    if (metrics) {
      console.log(metrics)
      if (opts.living && metrics.cloudMode && metrics.cloudMode !== (opts.without === 'clouds' ? 'off' : opts.layers ? 'layers' : 'volume'))
        throw new Error('Cloud mode mismatch')
      if (opts.living && opts.without !== 'clouds' && skyViews.includes(name) && !metrics.cloudActive) throw new Error('Cloud sky is missing')
      if (name.startsWith('shop-night') && (metrics.cloudActive || metrics.cloudBase)) throw new Error('Clouds inside shop')
      if (metrics.cloudMode && metrics.cloudMode !== 'off' && (name === 'sky-fair' || name === 'cloud-ground')) {
        if (!metrics.cloudBase || !metrics.cloudStrength) throw new Error('Missing daytime cloud shadows')
        // Read back only after the timed section. At midday the densest caps should
        // occlude much more light than gaps, even allowing for the slanted sun.
        metrics.cloudOcclusion = await page.evaluate(() => {
          const r = globalThis.game.renderer
          const tile = r.sky.layer.tile
          const pixels = new Uint8Array(tile.width * tile.height * 4)
          r.renderer.readRenderTargetPixels(tile, 0, 0, tile.width, tile.height, pixels)
          let dense = 0,
            clear = 0,
            caps = 0,
            gaps = 0
          for (let i = 0; i < pixels.length; i += 4) {
            if (pixels[i] > 160) {
              dense += pixels[i + 1]
              caps++
            } else if (pixels[i] < 4) {
              clear += pixels[i + 1]
              gaps++
            }
          }
          return { underCap: dense / (255 * caps), inGap: clear / (255 * gaps) }
        })
        const { underCap, inGap } = metrics.cloudOcclusion
        if (!(underCap > inGap + 0.25)) throw new Error('Midday cloud and shadow tile mismatch')
      }
      if (errors.length) throw new Error(errors.join('\n').slice(0, 3000))
      if (
        opts.living &&
        (metrics.fxSamples !== 0 ||
          metrics.maxPixels !== 1.3 ||
          metrics.shadow !== 4096 ||
          metrics.sceneReflections !== (opts.without !== 'water') ||
          Boolean(metrics.foliageLight) !== (opts.without !== 'leaves') ||
          metrics.volume !== (opts.without !== 'volume'))
      )
        throw new Error('Experimental Ultra settings not applied')
      if (opts.quality === 'ultra' && !opts.living && (metrics.shadow !== 4096 || metrics.ao !== 'High' || metrics.fxSamples !== 2 || metrics.maxPixels !== 3))
        throw new Error('Ultra HDR settings not applied')
      if (
        (opts.volume || opts.living) &&
        opts.without !== 'volume' &&
        (!metrics.volume || (name.startsWith('shop-night') ? !metrics.lampRadius : !metrics.ready))
      )
        throw new Error('No volume shadow input')
    }
    const file = resolve(outDir, `${name}.png`)
    let captured = false
    if (!meta.hud) {
      const b64 = await page.evaluate(async () => {
        const blob = await (globalThis.__stage ?? globalThis.game.renderer).picture()
        if (!blob) return null
        return await new Promise((resolve) => {
          const reader = new FileReader()
          reader.onload = () => {
            const s = String(reader.result || '')
            const i = s.indexOf(',')
            resolve(i >= 0 ? s.slice(i + 1) : null)
          }
          reader.onerror = () => resolve(null)
          reader.readAsDataURL(blob)
        })
      })
      if (b64) {
        writeFileSync(file, Buffer.from(b64, 'base64'))
        captured = true
      }
    }
    if (!captured) await page.screenshot({ path: file, timeout: opts.timeoutMs, animations: 'disabled' })
    const info = await page.evaluate(() => {
      const g = globalThis.game
      const f = g.renderer.frameStats()
      return { calls: f.calls, triangles: f.triangles, pipeline: g.renderer.pipeline, renderScale: g.renderer.governor.scale }
    })
    manifestShots.push({ name, file: `${name}.png`, ...meta, ...info, ...metrics })
    console.log(`[shot] ${name}.png (${info.calls} calls, ${Math.round(info.triangles / 1000)}k tris)`)
  }

  async function setupScene(shotOpts) {
    if (steady) await page.evaluate((scene) => globalThis.stillClock.seed(scene), JSON.stringify(shotOpts))
    const { pos, hour, month, zoom, hud = false, rotY = 0, weather = 'clear', wait = 1100 } = shotOpts
    await page.evaluate(
      ({ pos, zoom, hud, rotY, month }) => {
        const g = globalThis.game
        const p = [...g.entities.world.with('player', 'transform')][0].transform
        p.x = pos.x
        p.y = g.world.surfaceY(Math.floor(pos.x), Math.floor(pos.z))
        p.z = pos.z
        p.rotY = rotY
        g.engineConfig.camera.zoom = zoom
        g.renderer.iso.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
        g.ui.cinema.value = !hud
        const season = month >= 3 && month <= 5 ? 'spring' : month >= 6 && month <= 8 ? 'summer' : month >= 9 && month <= 11 ? 'autumn' : 'winter'
        g.events.emit('time:season', { season })
        // (`seasons` shows another month while the clock stays in its own: no white breath in June on a winter's day)
        const { config } = g
        globalThis.__breath ??= config.get('puffs').breath.opacity
        config.set('puffs', 'breath.opacity', season === 'winter' ? globalThis.__breath : 0)
      },
      { pos, zoom, hud, rotY, month },
    )
    await cmd(`weather ${weather}`)
    if (shotOpts.dried !== undefined) await cmd(`weather dried ${shotOpts.dried}`)
    await cmd(`time ${hour}`)
    await cmd(`seasons ${month}`)
    await settle(wait)
  }

  async function snap(name, shotOpts) {
    if (!want(name)) return
    console.log(`[shots] capturing ${name}`)
    await setupScene(shotOpts)
    if (shotOpts.view) {
      await page.evaluate(({ pos, zoom, view }) => {
        const g = globalThis.game,
          camera = g.renderer.iso
        camera.shot.target.set(pos.x + view[2], g.world.surfaceY(Math.floor(pos.x), Math.floor(pos.z)) + view[3], pos.z + view[4])
        Object.assign(camera.shot, { yaw: view[0], pitch: view[1], zoom, clip: 200 })
        camera.cut(true, 0.05)
      }, shotOpts)
      await settle(1500)
    }
    await recordShot(name, {
      scene: name,
      hour: shotOpts.hour,
      month: shotOpts.month,
      weather: shotOpts.weather ?? 'clear',
      zoom: shotOpts.zoom,
      hud: !!shotOpts.hud,
    })
    if (shotOpts.view) await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
  }

  /** Sets values of the plugins' configs ([plugin, path, value]); gives back what they were, in the same form. */
  const tune = (values) =>
    values.map(([id, path, value]) => {
      const { config } = globalThis.game
      const was = path.split('.').reduce((o, k) => o[k], config.get(id))
      config.set(id, path, value)
      return [id, path, was]
    })

  /** No ants underfoot and no butterfly over a face: those about go when the hero is far off, and none come. Gives back what `tune` does. */
  async function sendBugsOff(from) {
    const way = (p) => Math.hypot(p.x - from.x, p.z - from.z)
    const aside = [spots.house, spots.museum, spots.forest, spots.shore].reduce((a, b) => (way(b) > way(a) ? b : a))
    const before = await page.evaluate(tune, [['bugs', 'maxBugs', 0]])
    await page.evaluate(async ({ x, z }) => {
      const g = globalThis.game
      Object.assign([...g.entities.world.with('player', 'transform')][0].transform, { x, y: g.world.surfaceY(Math.floor(x), Math.floor(z)), z })
      for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame)
    }, aside)
    return before
  }

  /** A row of characters across the picture, facing the camera (tools/castRows.mjs). */
  async function snapCast(name, { cast, hour, month, yaw, turn: away = 0, weather = 'clear', lamp = false }) {
    const known = await page.evaluate(() => [...globalThis.game.models.all()].filter((m) => m.skinned).map((m) => m.id))
    const { figures, missing } = castRow(cast, new Set(known))
    if (missing.length) console.warn(`[shots] ${name}: no model yet, left out: ${missing.join(', ')}`)
    if (missing.length === cast.length) return
    if (spots.lawn.taken) console.warn(`[shots] ${name}: no clear lawn on this island: ${spots.lawn.taken} cells round the row are not level grass`)
    console.log(`[shots] capturing ${name}: ${figures.join(' ')}`)
    // (24 blocks are as high as the picture at zoom 1; a lamp takes a place at the end of the row)
    const zoom = Math.min(9, (24 * (opts.width / opts.height)) / ((figures.length - 1 + (lamp ? 1 : 0)) * STEP + 1.4))
    // nothing in front of them: no fair on the plaza beside them (its guest would stand in the row, its lamps light it: the
    // calendar goes by today's date), no tall wildflowers, no breath over the noses, and nothing left of the last weather
    const bugs = await sendBugsOff(spots.lawn)
    const before = await page.evaluate(tune, [
      ['events', 'force', 'none'],
      ['meadow', 'blooms.per', 0],
      ['meadow', 'blooms.border', 0],
      ['puffs', 'breath.opacity', 0],
      ['weather', 'blend', 0.5],
    ])
    await setupScene({ pos: spots.lawn, hour, month, zoom, weather, wait: 0 })
    await page.evaluate(
      ({ at, figures, step, yaw, away, zoom, lamp, half }) => {
        const g = globalThis.game
        const turn = (yaw * Math.PI) / 180
        /** `along` blocks to the right in the picture, `near` blocks towards the camera. */
        const place = (along, near = 0) => {
          const x = at.x + Math.cos(turn) * along + Math.sin(turn) * near
          const z = at.z - Math.sin(turn) * along + Math.cos(turn) * near
          return { x, y: g.world.surfaceY(Math.floor(x), Math.floor(z)), z, rotY: turn + (away * Math.PI) / 180 }
        }
        const model = { size: [1, 1, 1], color: '#fff', anchor: 'bottom' }
        const end = ((figures.length - 1) / 2) * step
        // (snow is as thick on them as it gets, without the wait; an older build has none)
        const { worn } = g.renderer.entityRenderer
        if (worn) worn.pace = { ...worn.pace, snowOn: 5 }
        globalThis.__row = figures.map((id, i) =>
          g.entities.spawn({
            name: id,
            transform: place(i * step - end),
            model: { shape: 'skinned', ref: id, ...model },
            biped: { speed: 0 },
            blobShadow: { radius: g.models.get(id)?.skinned.wide?.side ?? 0.34, opacity: 0.3 },
          }),
        )
        if (lamp)
          globalThis.__row.push(
            g.entities.spawn({
              transform: place(end + step, 0.4),
              decor: { piece: 'decor:lamp', variant: 'black' },
              model: { shape: 'voxel', ref: 'decor:lamp', ...model },
            }),
          )
        // the hero waits beside the picture, as far off as the row: the haze is counted from them
        Object.assign([...g.entities.world.with('player', 'transform')][0].transform, place(-half - 1.2))
        const cam = g.renderer.iso
        cam.shot.target.set(at.x, at.y, at.z)
        if (lamp) Object.assign(cam.shot.target, (({ x, z }) => ({ x, z }))(place(step / 2)))
        // (a long row is seen from as far off as the houses: what stands more than 5 blocks before it is cut away)
        Object.assign(cam.shot, { yaw, pitch: 13, zoom, clip: 5 })
        cam.cut(true, 0.05)
      },
      { at: spots.lawn, figures, step: STEP, yaw, away, zoom, lamp, half: ((12 / zoom) * opts.width) / opts.height },
    )
    // (what a weather leaves on things takes seconds to gather; how deep the snow lies is known after that)
    await settle(weather === 'clear' ? 5000 : 12_000)
    await page.evaluate(({ x, y, z }) => (globalThis.game.renderer.iso.shot.target.y = y + globalThis.game.renderer.groundLift(x, z) + 0.82), spots.lawn)
    await settle(300)
    await recordShot(name, { scene: name, hour, month, weather, zoom, hud: false })
    await page.evaluate(() => {
      globalThis.__row.forEach((e) => globalThis.game.entities.despawn(e))
      globalThis.game.renderer.iso.cut(false, 0.05)
    })
    await page.evaluate(tune, [...before, ...bugs])
  }

  /** What somebody does on the lawn, moment by moment (tools/castScenes.mjs). */
  async function snapScene(name, scene) {
    const names = picturesOf(name, scene)
    if (![name, ...names].some(want)) return
    console.log(`[shots] capturing ${name}`)
    const { who, yaw = 45, pitch = 16, up = 0.7, hour = '10:00', month = 6, weather = 'clear', before = BEFORE, moments = [0], follows } = scene
    // (all of them in the picture, on a phone's too)
    const wide = 2 * Math.max(...who.map((f) => Math.abs(f.at[0]))) + 1.5
    const zoom = follows ? scene.zoom : Math.min(scene.zoom, (24 * (opts.width / opts.height)) / wide)
    const bugs = await sendBugsOff(spots.lawn)
    const was = await page.evaluate(tune, [
      ['events', 'force', 'none'],
      ['meadow', 'blooms.per', 0],
      ['meadow', 'blooms.border', 0],
      ['puffs', 'breath.opacity', 0],
      ['weather', 'blend', 0.5],
      ['characters', 'idleEvery', 0],
    ])
    await setupScene({ pos: spots.lawn, hour, month, zoom, weather, wait: 0 })
    const at = spots.lawn
    await page.evaluate(({ who, at, yaw }) => void globalThis.__stage.put({ who, at, yaw }), { who, at, yaw })
    await page.evaluate((view) => globalThis.__stage.camera(view), { at, yaw, pitch, zoom, up, follows })
    await settle(0)
    await page.evaluate((before) => {
      const stage = globalThis.__stage
      stage.ready()
      stage.step(before)
      stage.act()
    }, before)
    for (const [i, moment] of moments.entries()) {
      await page.evaluate((seconds) => globalThis.__stage.step(seconds), moment - (moments[i - 1] ?? 0))
      await recordShot(names[i], { scene: name, hour, month, weather, zoom, moment, hud: false })
    }
    await page.evaluate(() => globalThis.__stage.clear())
    await page.evaluate(tune, [...was, ...bugs])
  }

  if (opts.only) {
    if (skyViews.some(want)) {
      const { pos, view } = spots.coast
      const horizon = { pos, zoom: 2.5, month: 7, view: [view[0] + 180, 6, 0, 3.3, 0], wait: 8500 }
      await snap('sky-clear', { ...horizon, hour: '12:30' })
      await snap('sky-fair', { ...horizon, hour: '12:30', weather: 'fair' })
      await snap('sky-cloudy', { ...horizon, hour: '12:30', weather: 'cloudy' })
      await snap('sky-dawn', { ...horizon, hour: '06:40', weather: 'fair' })
      await snap('sky-sunset', { ...horizon, hour: '17:30', weather: 'fair' })
      await snap('sky-wind', { ...horizon, hour: '12:30', weather: 'windy' })
    }
    await snap('cloud-ground', { pos: spots.museum, hour: '12:30', month: 7, zoom: 1.8, weather: 'fair', wait: 8500 })
    const forest = [
      'forest',
      'forest-close',
      'rays',
      'leaves',
      ...['spring', 'summer', 'autumn', 'winter', 'close'].map((s) => `seasons-grove-${s}`),
      'night-mist-grove',
      'night-mist-river',
    ].some(want)
      ? await page.evaluate(() => {
          const g = globalThis.game
          const trees = [...g.entities.world.with('tree', 'transform')].map((e) => e.transform)
          let best = 0,
            pos
          for (const t of trees) {
            const x = Math.floor(t.x),
              z = Math.floor(t.z) + 2
            const y = g.world.surfaceY(x, z)
            if (g.blockers.at(x, z) || g.world.getBlock(x, y - 1, z) !== 'core:grass') continue
            const score = trees.filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 36).length
            if (score > best) {
              best = score
              pos = { x: x + 0.5, y, z: z + 0.5 }
            }
          }
          if (!pos) throw new Error('No forest landmark')
          return pos
        })
      : null
    await snap('rays', { pos: forest, hour: '17:30', month: 5, zoom: 2.5, view: [-112, 21, 0, 1, 0], wait: 3500 })
    await snap('leaves', { pos: forest, hour: '17:30', month: 7, zoom: 3.4, view: [-104, 27, 0, 1, 0], wait: 2800 })
    // the same grove in four seasons (HEY-220): crowns leafing out, full, thinning and bare; evergreens stay full
    for (const [season, month] of [
      ['spring', 4],
      ['summer', 7],
      ['autumn', 10],
      ['winter', 1],
    ])
      await snap(`seasons-grove-${season}`, { pos: forest, hour: '13:00', month, zoom: 2.6, wait: 3500 })
    // mist pooling of a still night in the grove and by the river (HEY-221); the same spots at noon for contrast
    await snap('night-mist-grove', { pos: forest, hour: '04:30', month: 9, zoom: 2.2, wait: 4000 })
    await snap('night-mist-river', { pos: spots.river, hour: '04:30', month: 9, zoom: 2.2, wait: 4000 })
    // a night the sea glows in its surf (forced; on its own a night in ten or so); the river beside stays dark
    if (want('night-sea-glow')) {
      await cmd('sky glow')
      await snap('night-sea-glow', { ...spots.coast, hour: '01:30', month: 8, zoom: 4.3, wait: 4000 })
      await cmd('sky auto')
    }
    // close: leaves blown against the trunks and moss on their shaded side
    await snap('seasons-grove-close', { pos: forest, hour: '13:00', month: 10, zoom: 6, wait: 3500 })
    await snap('coast', { ...spots.coast, hour: '12:30', month: 7, zoom: 4.3, wait: 3000 })
    // one wind field (V09): a windy day over the meadow and by the water, twice — the front has moved on
    for (const n of [0, 1]) {
      await snap(`wind-meadow-${n}`, { pos: spots.tree, hour: '13:00', month: 6, zoom: 2.2, weather: 'windy', wait: n ? 700 : 9000 })
      await snap(`wind-shore-${n}`, { pos: spots.seaShore, hour: '13:00', month: 6, zoom: 2.6, weather: 'windy', wait: 700 })
    }
    // rain memory (V06): one spot dry, an hour and four hours after a downpour, and in the rain
    // (the rain last of all: the look of the weather takes seconds to settle after it)
    const dried = [
      ['village', spots.museum],
      ['shore', spots.seaShore],
      ['grove', spots.tree],
    ].map(([place, pos]) => [place, { pos, hour: '13:00', month: 6, zoom: 3.4, wait: 3000 }])
    for (const [place, at] of dried) {
      await snap(`rain-memory-${place}-0-dry`, at)
      await snap(`rain-memory-${place}-2-after-1h`, { ...at, dried: 1 })
      await snap(`rain-memory-${place}-3-after-4h`, { ...at, dried: 4 })
    }
    // (the second step: the seam at the museum's walls and its eaves dripping, close)
    await snap('rain-memory-eaves-after-1h', { pos: spots.museum, hour: '13:00', month: 6, zoom: 5.2, wait: 3000, dried: 1 })
    await snap('rain-memory-eaves-after-4h', { pos: spots.museum, hour: '13:00', month: 6, zoom: 5.2, wait: 3000, dried: 4 })
    // how things answer the light: glaze, glass, wicker and cloth side by side in the afternoon sun
    if (want('materials-row')) {
      await page.evaluate(({ x, z }) => {
        const g = globalThis.game
        globalThis.__row = ['vase', 'bottle', 'basket', 'cushion'].map((id, i) => {
          const at = { x: x + (i - 1.5) * 0.95 + 0.4, z: z + 0.9 - (i - 1.5) * 0.35 }
          return g.entities.spawn({
            transform: { ...at, y: g.world.surfaceY(Math.floor(at.x), Math.floor(at.z)), rotY: 0.5 },
            model: { shape: 'voxel', ref: `workshops:${id}`, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
          })
        })
      }, spots.stage)
      await snap('materials-row', { pos: spots.stage, hour: '15:30', month: 6, zoom: 9, wait: 4000 })
      await page.evaluate(() => globalThis.__row.forEach((e) => globalThis.game.entities.despawn(e)))
    }
    // the workshops' goods and the decor close up: smooth shapes with lips, bands, coils and handles
    const ws = (ids) => ({ refs: ids.map((id) => `workshops:${id}`) })
    const decor = (ids, o = {}) => ({ refs: ids.map((id) => `decor:${id}`), step: 1.5, zoom: 5.2, month: 11, ...o })
    const goods = {
      'goods-kiln': ws(['vase', 'urn', 'teapot', 'bottle', 'bowl', 'beaker']),
      'goods-kiln-more': ws(['lantern', 'spire', 'clay', 'glass']),
      'goods-wicker': ws(['basket', 'crib', 'stool', 'chair', 'tray', 'trunk', 'canoe', 'rack']),
      'goods-cloth': ws(['cushion', 'pouf', 'bolster', 'doll', 'linen', 'quilt']),
      'goods-cloth-tall': ws(['banner', 'screen', 'tent', 'loom']),
      'decor-yard': decor(['bench', 'crate', 'sign', 'fence', 'barrel', 'planter', 'workbench', 'flower_pot']),
      'decor-tall': decor(['lamp', 'birdhouse', 'wind_chime', 'stone_lantern', 'bonfire', 'bookshelf'], { per: 3 }),
      'decor-room': decor(['chair', 'armchair', 'rug_round', 'rug_square', 'books', 'gift_box', 'fossil_stand', 'candle']),
      // (wall pieces show their face to −z: turned round to the camera)
      'decor-wall': decor(['painting', 'wall_clock', 'wall_shelf', 'fish_trophy', 'butterfly_frame', 'wreath'], { per: 3, rotY: Math.PI + 0.8, lift: 0.5 }),
    }
    // things of the other sets, in plain voxels like the goods
    const things = (pack, ids) => ({ refs: ids.map((id) => `${pack}:${id}`), step: 1.5, zoom: 5.2, month: 6 })
    goods['things-kitchen'] = things('kitchen', ['bowl', 'plate', 'cup', 'pie', 'jar', 'bread'])
    goods['things-farm'] = things('farm', ['mound', 'sprout', 'young', 'plant_carrot', 'plant_tomato', 'plant_corn'])
    goods['things-festivals'] = things('festivals', ['paper_lantern', 'snow_globe', 'flower_tub', 'garland', 'bulb_crate', 'lights_lantern'])
    goods['things-tools'] = {
      ...things('core', ['shovel', 'axe', 'net', 'fishing_rod', 'watering_can']),
      refs: ['core:shovel', 'core:axe', 'core:net', 'core:fishing_rod', 'core:watering_can', 'balloons:slingshot', 'ladder:portable'],
      per: 4,
    }
    // insects close up: thin legs and feelers, wings with an edge and veins
    goods['bugs-wings'] = { ...things('collection', ['swallowtail', 'peacock_eye', 'bumblebee', 'dragonfly', 'moth', 'red_admiral']), step: 1.1, zoom: 11 }
    goods['bugs-legs'] = { ...things('collection', ['stag_beetle', 'ladybug', 'grasshopper', 'mantis', 'ant', 'snail']), step: 1.1, zoom: 11 }
    goods['things-stories'] = things('stories', ['hammock', 'tea_table', 'work_bench', 'reading_nook', 'night_lantern', 'post_table'])
    for (const [name, set] of Object.entries(goods)) {
      if (!want(name)) continue
      const per = set.per ?? (set.refs.length > 6 ? 4 : 3)
      await page.evaluate(
        ({ at, refs, per, step, rotY, lift }) => {
          const g = globalThis.game
          globalThis.__row = refs.map((ref, i) => {
            // (the camera looks along the diagonal: a row across the screen runs along +x −z, nearer rows are +x +z)
            const d = 0.3 + Math.floor(i / per) * step
            const t = ((i % per) - (per - 1) / 2) * step
            const p = { x: at.x + d + t, z: at.z + d - t }
            return g.entities.spawn({
              transform: { ...p, y: g.world.surfaceY(Math.floor(p.x), Math.floor(p.z)) + lift, rotY },
              model: { shape: 'voxel', ref, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
            })
          })
        },
        { at: spots.stage, refs: set.refs, per, step: set.step ?? 0.78, rotY: set.rotY ?? 0.8, lift: set.lift ?? 0 },
      )
      await snap(name, { pos: spots.stage, hour: '15:30', month: set.month ?? 6, zoom: set.zoom ?? (set.refs.length > 6 ? 6.2 : 7.5), wait: 4000 })
      await page.evaluate(() => globalThis.__row.forEach((e) => globalThis.game.entities.despawn(e)))
    }
    // a figure close up under a low and a high sun: morning, noon, evening and night: how the sun shades it and what it shadows on itself
    const bugs = [...opts.only].some((name) => name.startsWith('figure-')) ? await sendBugsOff(spots.stage) : []
    for (const [name, hour] of [
      ['figure-morning', '08:30'],
      ['figure-noon', '12:30'],
      ['figure-evening', '16:45'],
      ['figure-night', '23:00'],
    ])
      if (want(name)) await snap(name, { pos: spots.stage, hour, month: 6, zoom: 15, wait: 3000 })
    // (at eye level from two sides: the side the evening sun lights, the one turned from it, and under the high sun of noon)
    for (const [name, yaw, hour] of [
      ['figure-side', 60, '16:45'],
      ['figure-far', 240, '16:45'],
      ['figure-noon-side', 60, '12:30'],
    ])
      if (want(name)) await snap(name, { pos: spots.stage, hour, month: 6, zoom: 15, view: [yaw, 18, 0, 0.8, 0], wait: 3000 })
    await page.evaluate(tune, bugs)
    // the island remembers work: the lawn by a tree before and after a tree's worth of blows from one spot
    if (['memory-work-0', 'memory-work-1'].some(want)) {
      const at = { pos: spots.tree, hour: '13:00', month: 6, zoom: 4.6, wait: 2500 }
      await snap('memory-work-0', at)
      await page.evaluate(() => {
        const g = globalThis.game
        const actor = [...g.entities.world.with('player', 'transform')][0]
        for (let i = 0; i < 8; i++) g.events.emit('interaction:performed', { id: 'nature:shake', ctx: { actor } })
      })
      await snap('memory-work-1', at)
    }
    // what kind of water it is: the pond still, the river running to the sea, the sea rolling in
    if (['water-pond', 'water-river', 'water-mouth'].some(want)) {
      const at = await waterBanks()
      for (const k of ['pond', 'river', 'mouth']) if (at[k]) await snap(`water-${k}`, { pos: at[k], hour: '13:00', month: 6, zoom: 3.2, wait: 3000 })
    }
    // windows of their own: each villager's house in the evening (some in, some out) and at night (asleep)
    if ([0, 1, 2].some((i) => want(`windows-${i}-evening`) || want(`windows-${i}-night`))) {
      const homes = await page.evaluate(() =>
        [...globalThis.game.entities.world.with('villagerHome', 'transform')].map((e) => ({ x: e.transform.x, y: e.transform.y, z: e.transform.z + 2.5 })),
      )
      const zones = () => page.evaluate(() => [globalThis.game.renderer.lit.count, ...globalThis.game.renderer.lit.data].map((v) => +v.toFixed(2)).join(' '))
      for (const [i, pos] of homes.slice(0, 3).entries()) {
        await snap(`windows-${i}-evening`, { pos, hour: '19:30', month: 6, zoom: 4.2, wait: 14000 })
        if (want(`windows-${i}-evening`)) console.log(`[shots] lit zones: ${await zones()}`)
        await snap(`windows-${i}-night`, { pos, hour: '23:30', month: 6, zoom: 4.2, wait: 14000 })
        if (want(`windows-${i}-night`)) console.log(`[shots] lit zones: ${await zones()}`)
      }
    }
    // the same house as it looks lit and with a night-light (set by hand: nobody walks home within a shot)
    for (const [name, k, hour] of [
      ['windows-look-lit', 1, '19:30'],
      ['windows-look-asleep', 0.3, '23:30'],
    ]) {
      if (!want(name)) continue
      const pos = await page.evaluate((k) => {
        const g = globalThis.game
        const e = [...g.entities.world.with('villagerHome', 'transform')][0]
        g.renderer.setLit(e, k)
        return { x: e.transform.x, y: e.transform.y, z: e.transform.z + 2.5 }
      }, k)
      await snap(name, { pos, hour, month: 6, zoom: 4.2, wait: 5000 })
    }
    await snap('snow-shelter-grove', { pos: spots.tree, hour: '13:00', month: 1, zoom: 5.2, wait: 3000 })
    await snap('snow-shelter-village', { pos: spots.museum, hour: '13:00', month: 1, zoom: 5.2, wait: 3000 })
    await snap('rain-memory-snow', { pos: spots.museum, hour: '13:00', month: 1, zoom: 3.4, wait: 3000, dried: 1 })
    // the characters with a trade between two neighbours: by day, by a lamp, against the sun, in the rain and in the snow
    for (const [name, row] of Object.entries(ROWS)) if (want(name)) await snapCast(name, row)
    // …what they do on the lawn, and in the rooms, houses and boats of the island
    for (const [name, scene] of Object.entries(SCENES)) await snapScene(name, scene)
    for (const [name, place] of Object.entries(PLACES))
      if ([name, ...picturesOf(name, place)].some(want)) {
        console.log(`[shots] capturing ${name}`)
        // (one that fails does not take the others with it)
        try {
          await place.take({
            page,
            cmd,
            settle,
            everybody,
            setupScene,
            shoot: (end, meta = {}) => recordShot(end ? `${name}-${end}` : name, { scene: name, ...meta }),
            tune,
            spots,
          })
        } catch (e) {
          console.error(`[shots] ${name} FAILED:`, e)
          process.exitCode = 1
          await page.evaluate(() => {
            const { game, __stage } = globalThis
            game.ui.close()
            game.renderer.iso.cut(false, 0.05)
            __stage.run()
            // (not waited for: it may be that very change that hangs)
            if (game.interiors.current) void game.transit.change(__stage.player(), null)
          })
        }
      }
    for (const [place, at] of dried) await snap(`rain-memory-${place}-1-rain`, { ...at, weather: 'rain', wait: 9000 })
    const scenes = {
      forest: { pos: forest, hour: '17:30', month: 5 },
      grove: { pos: spots.tree, hour: '17:30', month: 5 },
      village: { pos: spots.museum, hour: '17:30', month: 5 },
      night: { pos: spots.stage, hour: '22:00', month: 7 },
      rain: { pos: spots.seaShore, hour: '16:00', month: 5, weather: 'rain' },
      snow: { pos: spots.museum, hour: '14:30', month: 1, weather: 'snowfall', hud: true },
    }
    for (const [name, scene] of Object.entries(scenes)) {
      await snap(name, { ...scene, zoom: 2.6, wait: 9000 })
      await snap(name + '-close', { ...scene, zoom: 4.8, wait: want(name) ? 1200 : 9000 })
    }
  }
  await snap('01-winter-closeup', { pos: spots.shore, hour: '17:00', month: 12, zoom: 5.0, hud: false, rotY: 0 })
  await snap('02-winter-hud', { pos: spots.shore, hour: '15:44', month: 12, zoom: 4.6, hud: true, rotY: 0 })
  await snap('03-spring-wide', { pos: spots.house, hour: '17:20', month: 4, zoom: 2.2, hud: false, rotY: 0 })
  // HEY-222: smoke from the chimney on a winter morning; summer seeds floating over the lawn at noon. Smoke and seeds
  // follow the calendar's season, not the look `seasons` previews: the date goes to that month, then back to today.
  if (want('smoke-winter-house') || want('seeds-summer')) {
    const today = await page.evaluate(() => new Date(globalThis.game.time.now().ms).toISOString().slice(0, 10))
    const aside = { x: spots.house.x + 3, y: 0, z: spots.house.z - 5.5 }
    await cmd(`time ${today.slice(0, 4)}-01-15`)
    await snap('smoke-winter-house', { pos: aside, hour: '08:00', month: 1, zoom: 2.2, rotY: 0.4, wait: 9000 })
    await cmd(`time ${today.slice(0, 4)}-07-15`)
    await snap('seeds-summer', { pos: spots.house, hour: '13:00', month: 7, zoom: 2.6, rotY: 0.4, wait: 3000 })
    await cmd(`time ${today}`)
  }
  await snap('04-spring-closeup', { pos: spots.tree, hour: '17:15', month: 4, zoom: 4.8, hud: false, rotY: 0 })
  await snap('05-summer-shore', { pos: spots.oceanBeach, hour: '16:30', month: 7, zoom: 4.2, hud: false, rotY: 0.4 })

  if (want('06-character-lineup')) {
    console.log('[shots] capturing 06-character-lineup')
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await cmd('lineup')
    await settle(1000)
    await recordShot('06-character-lineup', { scene: 'character-lineup', hour: '15:30', month: 5, weather: 'clear', zoom: 4.0, hud: false })
    await cmd('lineup off')
    await settle(400)
  }

  // the meadow's two kinds of grass, switched while the game runs (meadow config `grass`)
  for (const kind of ['soft', 'voxel']) {
    const name = `grass-${kind}`
    if (!want(name)) continue
    await page.evaluate((kind) => globalThis.game.config.set('meadow', 'grass', kind), kind)
    await snap(name, { pos: spots.stage, hour: '15:30', month: 6, zoom: 9, wait: 4000 })
    await page.evaluate(() => globalThis.game.config.set('meadow', 'grass', 'soft'))
  }

  if (want('07-player-tool-closeup')) {
    console.log('[shots] capturing 07-player-tool-closeup')
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl?.inventory) pl.inventory.equipped = 0
      const t = pl.transform
      t.rotY = 0.25
      const cam = g.renderer.iso
      cam.shot.target.set(t.x, t.y + 0.65, t.z)
      cam.shot.yaw = 10
      cam.shot.pitch = 16
      cam.shot.zoom = 8.5
      cam.shot.clip = 200
      cam.cut(true, 0.05)
    })
    await settle(800)
    await recordShot('07-player-tool-closeup', { scene: 'player-tool-closeup', hour: '15:30', month: 5, weather: 'clear', zoom: 8.5, hud: false })
    await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
  }

  // every tool of the starting kit in the fist, close up
  for (const [slot, tool] of ['shovel', 'axe', 'net', 'rod', 'can', 'big-shovel', 'slingshot'].entries()) {
    const name = `tool-in-hand-${tool}`
    if (!want(name)) continue
    console.log(`[shots] capturing ${name}`)
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await page.evaluate((slot) => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl?.inventory) pl.inventory.equipped = slot
      const t = pl.transform
      t.rotY = 0.25
      const cam = g.renderer.iso
      cam.shot.target.set(t.x, t.y + 0.65, t.z)
      Object.assign(cam.shot, { yaw: 10, pitch: 16, zoom: 8.5, clip: 200 })
      cam.cut(true, 0.05)
    }, slot)
    await settle(800)
    await recordShot(name, { scene: 'tool-in-hand', hour: '15:30', month: 5, weather: 'clear', zoom: 8.5, hud: false })
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl?.inventory) pl.inventory.equipped = null
      g.renderer.iso.cut(false, 0.05)
    })
  }

  if (want('08-villagers-closeup')) {
    console.log('[shots] capturing 08-villagers-closeup')
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await cmd('lineup bublik iriska kolyuchka ugu')
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl?.inventory) pl.inventory.equipped = null
      g.renderer.iso.shot.zoom = 5.2
    })
    await settle(900)
    await recordShot('08-villagers-closeup', { scene: 'villagers-closeup', hour: '15:30', month: 5, weather: 'clear', zoom: 5.2, hud: false })
    await cmd('lineup off')
    await settle(400)
  }

  // Every neighbour (HEY-84), four at a time with the player, walking: from the front, and from behind (tails, bags, scarves)
  const cast = await page.evaluate(() => [...globalThis.game.registries.get('villagers:villagers').all()].map((v) => v.id))
  for (let i = 0; i < cast.length; i += 4) {
    const name = `29-cast-${i / 4 + 1}`
    if (!want(`${name}-front`) && !want(`${name}-back`)) continue
    console.log(`[shots] capturing ${name}: ${cast.slice(i, i + 4).join(' ')}`)
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4, rotY: 0 })
    await cmd(`lineup ${cast.slice(i, i + 4).join(' ')}`)
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl.inventory) pl.inventory.equipped = null
      const all = [...g.entities.world.with('biped', 'transform')].filter((e) => Math.hypot(e.transform.x - pl.transform.x, e.transform.z - pl.transform.z) < 4)
      const walk = () => {
        if (globalThis.__castWalk !== walk) return
        for (const e of all) if (e.biped) e.biped.speed = 1
        requestAnimationFrame(walk)
      }
      globalThis.__castWalk = walk
      walk()
      g.renderer.iso.shot.zoom = 5.6
    })
    for (const [side, turn] of [
      ['front', 0],
      ['back', Math.PI * 0.8],
    ]) {
      if (!want(`${name}-${side}`)) continue
      await page.evaluate((turn) => {
        const g = globalThis.game
        const p = [...g.entities.world.with('player', 'transform')][0].transform
        for (const e of g.entities.world.with('biped', 'transform')) if (Math.hypot(e.transform.x - p.x, e.transform.z - p.z) < 4) e.transform.rotY = turn
      }, turn)
      await settle(900)
      await recordShot(`${name}-${side}`, { scene: 'cast', hour: '15:30', month: 5, weather: 'clear', zoom: 5.6, hud: false })
    }
    await page.evaluate(() => (globalThis.__castWalk = null))
    await cmd('lineup off')
    await settle(300)
  }

  if (want('09-human-outfits')) {
    console.log('[shots] capturing 09-human-outfits')
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4.0, hud: false, rotY: 0 })
    await page.evaluate(() => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      const px = pl.transform.x
      const pz = pl.transform.z
      const py = g.world.surfaceY(px, pz)
      pl.transform.rotY = 0
      const looks = ['wardrobe:look_professor', 'wardrobe:look_gardener', 'wardrobe:look_sailor', 'wardrobe:look_sunny']
      const reg = g.registries.get('wardrobe:options')
      const spawned = []
      looks.forEach((id, i) => {
        const opt = reg.get(id)
        if (!opt) return
        const slot = i < 2 ? i - 2 : i - 1
        const x = px + slot * 1.24
        const y = g.world.surfaceY(x, pz)
        spawned.push(
          g.entities.spawn({
            name: opt.name,
            transform: { x, y, z: pz, rotY: 0 },
            model: { shape: 'skinned', ref: opt.skin, size: [1, 1, 1], color: '#fff', anchor: 'bottom' },
            biped: { speed: 0 },
            blobShadow: { radius: 0.38, opacity: 0.34 },
          }),
        )
      })
      globalThis.__humanProps = spawned
      const cam = g.renderer.iso
      cam.shot.target.set(px, py + 0.72, pz)
      cam.shot.yaw = 0
      cam.shot.pitch = 13
      cam.shot.zoom = 5.0
      cam.shot.clip = 200
      cam.cut(true, 0.05)
    })
    await settle(900)
    await recordShot('09-human-outfits', { scene: 'human-outfits', hour: '15:30', month: 5, weather: 'clear', zoom: 5.0, hud: false })
    await page.evaluate(() => {
      const g = globalThis.game
      for (const e of globalThis.__humanProps ?? []) g.entities.despawn(e)
      g.renderer.iso.cut(false, 0.05)
    })
  }

  if (want('10-interior-house')) {
    console.log('[shots] capturing 10-interior-house')
    await page.evaluate(() => (globalThis.game.ui.cinema.value = true))
    await cmd('house in')
    await settle(1000, 'house:home')
    await recordShot('10-interior-house', { scene: 'house:home', hour: '15:30', month: 5, weather: 'clear', zoom: 3.2, hud: false })
    await cmd('house out')
    await settle(400)
  }

  // The HEY-69 pilot: the museum in the four weathers of docs/concepts/10-weather.jpg, the sea, the
  // way between them, and the player with one neighbour. A new weather takes `blend` seconds (8) to come.
  const museum = { pos: spots.museum, zoom: 3, rotY: 0.6, wait: 9000 }
  await snap('20-museum-golden', { ...museum, hour: '17:30', month: 5 })
  await snap('21-museum-storm', { ...museum, hour: '18:02', month: 5, weather: 'storm' })
  await snap('22-museum-blizzard', { ...museum, hour: '17:00', month: 1, weather: 'snowfall' })
  await snap('23-museum-fog', { ...museum, hour: '7:30', month: 5, weather: 'fog' })
  await snap('24-sea-shore', { pos: spots.seaShore, hour: '17:30', month: 5, zoom: 2.6, rotY: 0.4, wait: 9000 })
  await snap('25-sea-shore-closeup', { pos: spots.seaShore, hour: '17:30', month: 5, zoom: 4.8, rotY: 0.4 })
  await snap('26-route-wide', {
    pos: { x: (spots.house.x + spots.museum.x) / 2, y: 0, z: (spots.house.z + spots.museum.z) / 2 },
    hour: '17:30',
    month: 5,
    zoom: 1.6,
  })

  // The rollout (HEY-87, HEY-86): the zones the pilot did not cover, through the year, and the river in every water's light
  for (const [n, zone] of [
    [30, 'forest'],
    [31, 'terrace'],
    [32, 'river'],
    [33, 'village'],
  ])
    for (const [month, when] of [
      [5, 'may'],
      [8, 'august'],
      [10, 'october'],
      [1, 'january'],
    ])
      await snap(`${n}-${zone}-${when}`, { pos: spots[zone], hour: '15:30', month, zoom: 2.4, rotY: 0.4 })

  // Fronts (HEY-83): the house at each of its sizes and the stall, in the golden hour and at night
  for (const level of [1, 2, 3]) {
    if (['golden', 'night', 'day'].some((t) => want(`40-house-${level}-${t}`))) await cmd(`house level ${level}`)
    for (const [hour, t] of [
      ['12:30', 'day'],
      ['17:30', 'golden'],
      ['21:30', 'night'],
    ])
      await snap(`40-house-${level}-${t}`, { pos: spots.house, hour, month: 5, zoom: 4, rotY: 0.4 })
  }
  await snap('41-stall-golden', { pos: spots.stall, hour: '17:30', month: 5, zoom: 4, rotY: 0.4 })
  await snap('41-stall-night', { pos: spots.stall, hour: '21:30', month: 5, zoom: 4, rotY: 0.4 })
  // …and the rooms of the house after dark
  if (want('42-home-day') || want('42-home-night')) {
    await cmd('house in')
    for (const [hour, t] of [
      ['15:30', 'day'],
      ['21:30', 'night'],
    ]) {
      await cmd(`time ${hour}`)
      await settle(1500, 'house:home')
      if (want(`42-home-${t}`)) await recordShot(`42-home-${t}`, { scene: 'house:home', hour, month: 5, weather: 'clear', zoom: 4, hud: false })
    }
    await cmd('house out')
    await settle(400)
  }

  // The HUD over bright snow at noon (HEY-85)
  await snap('43-hud-snow', { pos: spots.village, hour: '12:30', month: 1, zoom: 3.4, hud: true, rotY: 0.4 })

  // The pair, standing and in mid-step
  for (const [name, speed] of [
    ['27-pair-idle', 0],
    ['28-pair-walk', 1],
  ]) {
    if (!want(name)) continue
    console.log(`[shots] capturing ${name}`)
    await setupScene({ pos: spots.stage, hour: '15:30', month: 5, zoom: 4, rotY: 0 })
    await cmd('lineup bublik')
    await page.evaluate((speed) => {
      const g = globalThis.game
      const pl = [...g.entities.world.with('player', 'transform')][0]
      if (pl.inventory) pl.inventory.equipped = null
      const other = [...g.entities.world.with('biped', 'transform')].find(
        (e) => e !== pl && Math.hypot(e.transform.x - pl.transform.x, e.transform.z - pl.transform.z) < 1.5,
      )
      // (the player's own speed is set from the keys every tick: set ours right before each picture)
      const walk = () => {
        if (globalThis.__pairWalk !== walk) return
        for (const e of [pl, other]) if (e?.biped) e.biped.speed = speed
        requestAnimationFrame(walk)
      }
      globalThis.__pairWalk = walk
      if (speed) walk()
      g.renderer.iso.shot.target.x += 0.62
      g.renderer.iso.shot.zoom = 6.5
    }, speed)
    await settle(1000)
    await recordShot(name, { scene: name, hour: '15:30', month: 5, weather: 'clear', zoom: 6.5, hud: false })
    await page.evaluate(() => (globalThis.__pairWalk = null))
    await cmd('lineup off')
    await settle(400)
  }

  // Тоша's shop: the whole room, then as it is played (default zoom, HUD), then grown to its last level
  // the mentors at their tools: mid-cycle, with the hero near, and in a talk (the tool let go)
  for (const trade of ['kiln', 'loom', 'grove']) {
    if (!wantAny(`craft-${trade}`, ['room', 'later', 'side', 'near', 'talk'])) continue
    console.log(`[shots] capturing craft-${trade}`)
    const room = `workshops:${trade}`
    await cmd('weather clear')
    await cmd('time 16:00')
    const stand = (near, yaw, pitch = 0) =>
      page.evaluate(
        ({ room, near, yaw, pitch }) => {
          const g = globalThis.game
          const a = g.interiors.area(room)
          const actor = [...g.entities.world.with('player', 'transform')][0]
          const p = actor.transform
          // (near enough for the mentor to notice, `workshops.keeper.near`: they stay at the tool then)
          Object.assign(p, near ? { x: a.x + 10.3, z: a.z + 7.2, rotY: Math.PI } : { x: a.x + 8.5, z: a.z + 13.5, rotY: Math.PI })
          g.ui.cinema.value = true
          const cam = g.renderer.iso
          cam.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
          cam.shot.target.set(a.x + 9.8, p.y + 0.55, a.z + 5.2)
          cam.shot.yaw = yaw
          cam.shot.pitch = pitch || g.engineConfig.camera.pitch
          cam.shot.zoom = pitch ? 11 : 7
          cam.shot.clip = 200
          cam.cut(true, 0.05)
        },
        { room, near, yaw, pitch },
      )
    await page.evaluate((room) => {
      const g = globalThis.game
      const a = g.interiors.area(room)
      void g.transit.change([...g.entities.world.with('player', 'transform')][0], room, { x: a.x + 8.5, y: 8, z: a.z + 13.5, rotY: Math.PI })
    }, room)
    await settle(1200, room)
    await page.evaluate(() => globalThis.game.ui.close())
    // the whole room from the way in: is it this workshop and no other, with nobody named?
    await page.evaluate((room) => {
      const g = globalThis.game
      const a = g.interiors.area(room)
      const p = [...g.entities.world.with('player', 'transform')][0].transform
      g.ui.cinema.value = true
      const cam = g.renderer.iso
      cam.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
      cam.shot.target.set(a.x + 8, p.y + 1, a.z + 6.5)
      cam.shot.yaw = 45
      cam.shot.pitch = g.engineConfig.camera.pitch
      cam.shot.zoom = 2.3
      cam.shot.clip = 200
      cam.cut(true, 0.05)
    }, room)
    await settle(2200, room)
    await recordShot(`craft-${trade}-room`, { scene: room, hour: '16:00', zoom: 2.3, hud: false })
    await stand(false, 45)
    await settle(2600, room)
    await recordShot(`craft-${trade}`, { scene: room, hour: '16:00', zoom: 7, hud: false })
    await settle(1700, room)
    await recordShot(`craft-${trade}-later`, { scene: room, hour: '16:00', zoom: 7, hud: false })
    // level with the work, from the side: do the paws rest on it?
    await stand(false, 0, 14)
    await settle(1500, room)
    await recordShot(`craft-${trade}-side`, { scene: room, hour: '16:00', zoom: 11, hud: false })
    await stand(true, 45)
    await settle(2600, room)
    await recordShot(`craft-${trade}-near`, { scene: room, hour: '16:00', zoom: 7, hud: false })
    await page.evaluate((room) => {
      const g = globalThis.game
      const a = g.interiors.area(room)
      const actor = [...g.entities.world.with('player', 'transform')][0]
      g.ui.cinema.value = false
      g.interactions.perform({ actor, held: null, block: 'air', entities: [], x: a.x + 9, y: 8, z: a.z + 5 })
    }, room)
    await settle(3500, room)
    await recordShot(`craft-${trade}-talk`, { scene: room, hour: '16:00', hud: true })
    await page.evaluate(() => {
      const g = globalThis.game
      g.ui.close()
      void g.transit.change([...g.entities.world.with('player', 'transform')][0], null)
    })
    await settle(1200)
  }
  if (wantAny('11-interior-shop', ['hud', 'night', 'night-hud', 'l3', 'l5', 'l5-night'])) {
    console.log('[shots] capturing 11-interior-shop')
    const meta = { scene: 'shop:room', hour: '15:30', month: 5, weather: 'clear' }
    await cmd('weather clear')
    await cmd('time 15:30')
    await cmd('seasons 5')
    await cmd('shop in')
    await settle(1200, 'shop:room')
    await page.evaluate(() => globalThis.game.ui.close())
    const stand = (whole) =>
      page.evaluate((whole) => {
        const g = globalThis.game
        const a = g.interiors.area('shop:room')
        const x0 = a.x + Math.floor((a.w - 12) / 2)
        const z0 = a.z + Math.floor((a.d - 10) / 2)
        const p = [...g.entities.world.with('player', 'transform')][0].transform
        Object.assign(p, { x: x0 + 5.5, z: z0 + 7.6, rotY: Math.PI })
        g.engineConfig.camera.zoom = 4.6
        g.ui.cinema.value = whole
        const cam = g.renderer.iso
        cam.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
        if (whole) {
          cam.shot.target.set(x0 + 6, p.y + 1, z0 + 5)
          cam.shot.yaw = 45
          cam.shot.pitch = g.engineConfig.camera.pitch
          cam.shot.zoom = 2
          cam.shot.clip = 200
        }
        cam.cut(whole, 0.05)
      }, whole)
    await stand(true)
    await settle(1800, 'shop:room')
    await recordShot('11-interior-shop', { ...meta, zoom: 2, hud: false })
    await stand(false)
    await settle(1800, 'shop:room')
    await recordShot('11-interior-shop-hud', { ...meta, zoom: 4.6, hud: true })
    // the same at night, then by day and by night as it grows
    const at = async (hour, name, whole, extra = {}) => {
      await cmd(`time ${hour}`)
      await stand(whole)
      await settle(1800, 'shop:room')
      await recordShot(name, { ...meta, hour, zoom: whole ? 2 : 4.6, hud: !whole, ...extra })
    }
    await at('21:30', '11-interior-shop-night', true)
    await at('21:30', '11-interior-shop-night-hud', false)
    const grow = (to) =>
      page.evaluate((to) => {
        const g = globalThis.game
        const shop = g.services.get('shop:counter')
        const pl = [...g.entities.world.with('player', 'transform')][0]
        for (let n = shop.next(); n && n.level <= to; n = shop.next()) {
          g.services.get('economy:wallet').bells.value = n.bells
          for (const it of n.items) g.services.get('items:inventory').add(pl, it.item, it.count, { quiet: true })
          if (shop.upgrade(pl) !== 'ok') throw new Error(`shots: the shop stays at level ${shop.level()}`)
        }
      }, to)
    await grow(3)
    await at('15:30', '11-interior-shop-l3', true, { shopLevel: 3 })
    await grow(5)
    await at('15:30', '11-interior-shop-l5', true, { shopLevel: 5 })
    await at('21:30', '11-interior-shop-l5-night', true, { shopLevel: 5 })
    await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
  }

  if (opts.only && (want('shop-night') || want('shop-night-close'))) {
    await cmd('weather clear')
    await cmd('time 21:30')
    await cmd('seasons 5')
    await cmd('shop in')
    await settle(1600, 'shop:room')
    await page.evaluate(() => globalThis.game.ui.close())
    for (const [name, zoom] of [
      ['shop-night', 2],
      ['shop-night-close', 4],
    ]) {
      if (!want(name)) continue
      await page.evaluate((zoom) => {
        const g = globalThis.game
        const a = g.interiors.area('shop:room')
        const p = [...g.entities.world.with('player', 'transform')][0].transform
        const cam = g.renderer.iso
        g.ui.cinema.value = true
        cam.shot.target.set(a.x + Math.floor(a.w / 2), p.y + 1, a.z + Math.floor(a.d / 2))
        Object.assign(cam.shot, { yaw: 45, pitch: g.engineConfig.camera.pitch, zoom, clip: 200 })
        cam.cut(true, 0.05)
      }, zoom)
      await settle(1800, 'shop:room')
      await recordShot(name, { scene: 'shop:room', hour: '21:30', month: 5, weather: 'clear', zoom, hud: false })
    }
    await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
    await page.evaluate(() => {
      const g = globalThis.game
      void g.transit.change([...g.entities.world.with('player', 'transform')][0], null)
    })
    await settle(1200)
  }

  if (opts.only) {
    // warm grass at night with the fireflies out
    await snap('night-fireflies', { pos: spots.stage, hour: '22:30', month: 7, zoom: 4.2, wait: 6000 })

    if (want('snow-footprints')) {
      console.log('[shots] capturing snow-footprints')
      const scene = { pos: spots.stage, hour: '12:30', month: 1, zoom: 5.2, weather: 'snowfall' }
      await setupScene({ ...scene, wait: 6000 })
      for (const key of ['KeyS', 'KeyD']) {
        await page.keyboard.down(key)
        await settle(1300)
        await page.keyboard.up(key)
      }
      await settle(600)
      const { pos: _, ...meta } = scene
      await recordShot('snow-footprints', { scene: 'snow-footprints', ...meta, hud: false })
    }

    if (want('fish-float')) {
      console.log('[shots] capturing fish-float')
      const scene = { pos: (await waterBanks()).pond, hour: '13:00', month: 7, zoom: 5 }
      await setupScene({ ...scene, wait: 4000 })
      await page.evaluate(() => {
        const g = globalThis.game
        const actor = [...g.entities.world.with('player', 'transform')][0]
        const { x, z } = actor.transform
        g.services.get('items:inventory').add(actor, 'core:fishing_rod', 1, { quiet: true })
        const rod = actor.inventory.slots.findIndex((s) => s?.id === 'core:fishing_rod')
        if (rod < 0) throw new Error('shots: no rod in the pockets')
        actor.inventory.equipped = rod
        const cast = g.interactionDefs.get('fishing:cast')
        // the nearest water a little way out
        for (let far = 2.5; far < 6; far += 0.5)
          // (away from the camera first, then to either side)
          for (const turn of [12, 13, 11, 14, 10, 9, 8]) {
            const at = { x: Math.floor(x + Math.sin((turn * Math.PI) / 8) * far), z: Math.floor(z + Math.cos((turn * Math.PI) / 8) * far) }
            const ctx = { actor, ...at, held: 'core:fishing_rod' }
            if (!cast.when(ctx)) continue
            actor.transform.rotY = Math.atan2(at.x + 0.5 - x, at.z + 0.5 - z)
            if (cast.run(ctx) !== false && !cast.when(ctx)) return
          }
        throw new Error('shots: no water to cast into')
      })
      await settle(8000)
      const { pos: _, ...meta } = scene
      await recordShot('fish-float', { scene: 'fish-float', ...meta, weather: 'clear', hud: false })
    }

    if (want('museum-fish')) {
      console.log('[shots] capturing museum-fish')
      await cmd('weather clear')
      await cmd('time 13:00')
      await cmd('museum all')
      await cmd('museum in fish')
      await settle(3000, 'museum:hall_fish')
      await page.evaluate(() => {
        const g = globalThis.game
        const a = g.interiors.area('museum:hall_fish')
        const y = [...g.entities.world.with('player', 'transform')][0].transform.y
        const cam = g.renderer.iso
        g.ui.cinema.value = true
        cam.shot.target.set(a.x + a.w / 2, y + 1, a.z + a.d / 2)
        Object.assign(cam.shot, { yaw: 45, pitch: g.engineConfig.camera.pitch, zoom: 2.4, clip: 200 })
        cam.cut(true, 0.05)
      })
      await settle(2000, 'museum:hall_fish')
      await recordShot('museum-fish', { scene: 'museum-fish', hour: '13:00', month: 7, weather: 'clear', zoom: 2.4, hud: false })
      await page.evaluate(() => globalThis.game.renderer.iso.cut(false, 0.05))
      await cmd('museum out')
      await settle(1200)
    }
  }

  const manifest = {
    dist: opts.dist,
    commit,
    generatedAt: new Date().toISOString(),
    quality: opts.quality,
    ...(opts.living && { living: true, without: opts.without }),
    pipeline: manifestShots[0]?.pipeline ?? 'unknown',
    viewport: { width: opts.width, height: opts.height },
    seed: 7,
    shots: manifestShots,
  }
  writeFileSync(resolve(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  await byNodes()
  console.log(`Saved ${manifestShots.length} shots and manifest.json to ${outDir}`)
  const passed = [...(opts.only ?? [])].filter((name) => !manifestShots.some((s) => s.name === name || s.scene === name))
  if (passed.length) {
    console.error(`[shots] asked for, but not taken: ${passed.join(', ')}`)
    process.exitCode = 1
  }
} finally {
  await browser.close()
}
