#!/usr/bin/env node
/**
 * How long a frame of the island takes the machine, in milliseconds, vsync or not (HEY-339).
 *
 *   npm run m1 -- frame                      builds and measures on the second Mac, brings the numbers back, compares with the baseline
 *   npm run build && npm run frame           the same here
 *   npm run frame -- --parts                 also: how much shorter the frame is without each part (`--parts ao,trees` for some)
 *   npm run frame -- --compare <a> <b>       two results against each other
 *   npm run frame -- --fewer                 with as many pixels as the game draws on a GPU that does not keep up
 *   npm run frame -- --pixels 1              with so many megapixels at most, whatever the level says
 *   npm run frame -- --when night,rain       at another time (`noon`, `night`, `rain`, `winter`); `--spots shore` has the sea in view
 *   npm run frame -- --nodes                 every place also with the trees made of nodes (`render.nodes.leaves`), by turns
 *   npm run frame -- --apart 60 --visits 11  the game plays for a minute between visits: does the machine slow down as it warms?
 *   … --quality medium,high --spots village,forest --visits 3 --rounds 3 --out <file> --dist <index.html>
 *
 * `npm run profile` counts the frames the browser shows: a screen of 60 Hz gives 16.6 ms whatever the frame costs. Here the
 * game's own loop is held, its last frame is drawn again and again, and the GPU is waited for after each. The scene stands
 * still: summer, noon, a clear sky (unless `--when` says otherwise), 1920 × 1080 at DPR 2, dynamic resolution and the eye's adaptation off, the interface (and
 * the blur of its glass) hidden.
 *
 * It is the drawing of one frame alone, the script first and then the GPU: for telling builds apart. In play the two overlap,
 * and the game's own work comes on top; frames per second are for `npm run profile`.
 *
 * Only an idle machine tells the truth: a busy one is up to a fifth off. The places are gone round several times, so that what
 * else runs for a while (macOS looking through its photos takes the GPU too) does not fall on one of them alone. A result says
 * which programs were busy and how far its rounds lie apart.
 */
import { chromium } from '@playwright/test'
import { execSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compare, median, NOISE, summary, unlike } from './frameReport.mjs'

/** The numbers the speed epic (HEY-338) starts from. */
const BASELINE = 'docs/audits/30-m1-frame-baseline.json'
const TIMEOUT = 240_000
const QUALITIES = ['low', 'medium', 'high', 'ultra']
const SPOTS = ['village', 'forest', 'shore']
/** When it is: the month the island is made in, and what the console is told. At night the lamps of the village are lit. */
const WHEN = {
  noon: { month: 7, lines: ['weather clear', 'time 12:00'] },
  night: { month: 7, lines: ['weather clear', 'time 22:00'] },
  rain: { month: 7, lines: ['weather rain', 'time 12:00'] },
  winter: { month: 1, lines: ['weather clear', 'time 12:00'] },
}

const opts = {
  dist: 'dist/index.html',
  out: '',
  commit: '',
  quality: 'medium,high',
  spots: 'village,forest',
  when: 'noon',
  visits: 3,
  rounds: 3,
  apart: 0,
  frames: 12,
  pixels: 0,
  fewer: false,
  nodes: false,
  parts: '',
}
const DIST = opts.dist
const args = process.argv.slice(2)
const stop = (why) => {
  console.error(`frame: ${why}`)
  process.exit(1)
}
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const sh = (command) => {
  try {
    return execSync(command, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

function tell(before, after) {
  console.log(`\n${before.version} (${before.commit}) → ${after.version} (${after.commit}), ms a frame`)
  for (const row of compare(before, after)) {
    const change = `${row.ms > 0 ? '+' : ''}${row.ms.toFixed(1)} (${(row.share * 100).toFixed(1)} %)`
    const [was, is] = [row.before, row.after].map((ms) => ms.toFixed(1).padStart(6))
    console.log(`  ${row.scene.padEnd(22)} ${was} → ${is}   ${row.told ? change : `${change}, within the noise`}`)
  }
  for (const line of unlike(before, after)) console.log(`  ! ${line}`)
}

const two = args.indexOf('--compare')
if (two >= 0) {
  const [before, after] = args.slice(two + 1)
  if (!before || !after) stop('--compare <before.json> <after.json>')
  tell(read(before), read(after))
  process.exit(0)
}
for (let i = 0; i < args.length; i++) {
  const key = args[i].replace(/^--/, '')
  if (!args[i].startsWith('--') || !(key in opts)) stop(`what is ${args[i]}? There are --${Object.keys(opts).join(', --')}, --compare`)
  const value = args[i + 1]?.startsWith('--') ? undefined : args[++i]
  if (key === 'parts') opts.parts = value ?? 'all'
  else if (typeof opts[key] === 'boolean') value === undefined ? (opts[key] = true) : stop(`--${key} takes no value`)
  else if (value === undefined) stop(`--${key} needs a value`)
  else opts[key] = typeof opts[key] === 'number' ? Number(value) : value
}
/** Names from a list, all of them known: the game takes a level it does not know for High. */
const names = (key, known) => {
  const list = opts[key].split(',').map((name) => name.trim())
  const odd = list.filter((name) => !known.includes(name))
  return odd.length ? stop(`--${key} ${odd.join(', ')}: there are ${known.join(', ')}`) : list
}
const qualities = names('quality', QUALITIES)
const places = names('spots', SPOTS)
const times = names('when', Object.keys(WHEN))
for (const key of ['visits', 'rounds', 'frames']) if (!Number.isInteger(opts[key]) || opts[key] < 1) stop(`--${key}: a whole number, one at least`)
if (opts.pixels !== 0 && !(opts.pixels >= 0.5 && opts.pixels <= 40)) stop('--pixels: megapixels, from 0.5 to 40')
if (!(opts.apart >= 0 && opts.apart <= 600)) stop('--apart: seconds, 600 at most')
// (that part puts three's own shader in place of ours, and nodes have no such text to put it in)
if (opts.nodes && ['all', 'trees'].some((part) => opts.parts.split(',').includes(part))) stop('--nodes: without the part `trees`, name the others')
if (opts.visits * opts.rounds < 2) stop('one round alone tells nothing of how far they lie apart')
if (!existsSync(opts.dist)) stop(`no ${opts.dist}: \`npm run build\` first`)

const cpu = os.cpus()[0].model
/** Which build it is: the one checked out here, if it was built from what lies here now. */
function commitHere() {
  if (opts.dist !== DIST) return 'unknown'
  const built = statSync(opts.dist).mtimeMs
  const sources = sh('git ls-files --cached --others --exclude-standard src content config mods index.html vite.config.ts').split('\n')
  if (sources.some((file) => existsSync(file) && statSync(file).mtimeMs > built)) {
    console.warn(`frame: ! ${opts.dist} is older than its sources: \`npm run build\` first, or tell --commit`)
    return 'unknown'
  }
  return (sh('git rev-parse --short HEAD') || 'unknown') + (sh('git status --porcelain') && '-dirty')
}
const commit = opts.commit || commitHere()
const out = resolve(opts.out || `reports/frame/${cpu.replace(/\W+/g, '-').toLowerCase()}-${commit}-${Date.now()}.json`)
/** Programs that are not ours and take a good part of a core now: `mediaanalysisd 128 %`. */
function others() {
  const ours = /Chrome|chrome|\bnode\b|WindowServer|\/ps$|sshd/
  return sh('ps -Aro %cpu=,comm=')
    .split('\n')
    .map((line) => /^\s*([\d.]+)\s+(.+)$/.exec(line))
    .filter((m) => m && Number(m[1]) > 25 && !ours.test(m[2]))
    .map((m) => ({ name: m[2].split('/').at(-1), cpu: Math.round(Number(m[1])) }))
}
/** On its battery, or saving it, a laptop draws slower. */
const power = { source: /'(.+?)'/.exec(sh('pmset -g batt'))?.[1] ?? 'unknown', low: /\b(?:low)?powermode\s+1\b/.test(sh('pmset -g')) }

// a real browser with the real GPU, not held back to the screen's rate
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--disable-renderer-backgrounding'],
})
const result = {
  commit,
  version: opts.dist === DIST ? read('package.json').version : 'unknown',
  date: new Date().toISOString(),
  cpu,
  chrome: browser.version(),
  power,
  visits: opts.visits,
  rounds: opts.rounds,
  others: {},
  scenes: [],
}
if (power.low || power.source.startsWith('Battery')) console.warn(`frame: ! on ${power.source}${power.low ? ', saving it' : ''}: slower than on the mains`)

/** The place is whole: its ground, its things, its walls, and nothing of it is still on the way. */
async function settle(page, ms) {
  for (let still = 0; still < 2; still++) {
    await page.waitForFunction(
      () => {
        const g = globalThis.game
        const { chunks } = g.renderer
        const coming = chunks.pending + g.modelLibrary.loads.pending + g.materialTextures.pending
        return g.interiors.current === null && !g.changingPlace && chunks.terrainReady && coming === 0
      },
      null,
      { timeout: TIMEOUT },
    )
    await page.waitForTimeout(ms)
  }
  const lost = await page.evaluate(() => globalThis.game.modelLibrary.loads.lost)
  if (lost) throw new Error(`${lost} models did not load: the frame would be too cheap`)
}

async function island(quality, when) {
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 2 })
  const page = await context.newPage()
  page.on('pageerror', (e) => console.error('frame: the game says:', e.message))
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('ERR_FAILED') && console.error('frame: the game says:', m.text()))
  await page.route('**/*', (route) => (/^(file|data|blob):/.test(route.request().url()) ? route.continue() : route.abort()))
  await page.addInitScript(
    ({ q, month }) => {
      // one and the same day whenever it is run: a date changed in the game is lived through, with newcomers and weeds, and who
      // is out of doors goes by the hour the island is made at
      const Real = Date
      const shift = new Real(2026, month - 1, 15, 11).getTime() - Real.now()
      globalThis.Date = class extends Real {
        constructor(...when) {
          super(...(when.length ? when : [Real.now() + shift]))
        }
        static now() {
          return Real.now() + shift
        }
      }
      navigator.getGamepads = () => []
      localStorage.setItem('cl-settings', JSON.stringify({ quality: q, showFps: false, dynamicResolution: false }))
    },
    { q: quality, month: WHEN[when].month },
  )
  await page.goto(pathToFileURL(resolve(opts.dist)).href + '?test')
  await page.waitForFunction(() => !!globalThis.game?.sessions, null, { timeout: TIMEOUT })
  await page.evaluate(() => globalThis.game.title.create({ name: 'Замер', player: 'Тест', seed: 7, intro: false }))
  await page.evaluate(({ pixels, fewer }) => {
    const g = globalThis.game
    g.time.claim('crafting:lesson')
    g.scheduler.setEnabled('villagers:brains', false)
    g.config.setMany('engine', { 'fx.adapt.enabled': false, 'fx.dynamic.enabled': false, 'render.fewer': fewer, ...(pixels && { 'render.maxPixels': pixels }) })
  }, opts)
  await settle(page, 700)
  await page.evaluate(() => globalThis.game.ui.close())
  // (the weather first: with a leap of the clock after it, it is there at once and does not clear up for seconds)
  await page.evaluate((lines) => lines.forEach((line) => globalThis.game.devConsole.execute(line)), WHEN[when].lines)
  return page
}

/**
 * Where the player stands: at the village's start; on the grass with the most trees around, seen from farther (more crowns in
 * the picture); or on the nearest land with the sea over half of what is before them.
 */
const spotsOf = (page) =>
  page.evaluate(() => {
    const g = globalThis.game
    const w = g.world
    const start = [...g.entities.world.with('player', 'transform')][0].transform
    const trees = [...g.entities.world.with('tree', 'transform')].map((e) => e.transform)
    let most = 0
    let forest = null
    for (const t of trees) {
      const x = Math.floor(t.x)
      const z = Math.floor(t.z) + 2
      if (g.blockers.at(x, z) || w.getBlock(x, w.surfaceY(x, z) - 1, z) !== 'core:grass') continue
      const near = trees.filter((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 36).length
      if (near > most) {
        most = near
        forest = { x: x + 0.5, z: z + 0.5, zoom: 2.6 }
      }
    }
    const { zoom } = g.engineConfig.camera
    const wet = (x, z) => w.getBlock(x, w.surfaceY(x, z), z) === 'core:water'
    const { sizeX, sizeZ } = g.renderer.world
    let shore = null
    let far = Infinity
    for (let x = 12; x < sizeX - 12; x++)
      for (let z = 16; z < sizeZ - 8; z++) {
        const away = Math.hypot(x - start.x, z - start.z)
        if (away >= far || wet(x, z) || g.blockers.at(x, z)) continue
        let cells = 0
        for (let dx = -8; dx <= 8; dx++) for (let dz = -12; dz <= 3; dz++) if (wet(x + dx, z + dz)) cells++
        if (cells < 0.5 * 17 * 16) continue
        far = away
        shore = { x: x + 0.5, z: z + 0.5, zoom }
      }
    return { village: { x: start.x, z: start.z, zoom }, forest, shore }
  })

async function stand(page, spot) {
  await page.evaluate((s) => {
    const g = globalThis.game
    const p = [...g.entities.world.with('player', 'transform')][0].transform
    Object.assign(p, { x: s.x, y: g.world.surfaceY(Math.floor(s.x), Math.floor(s.z)), z: s.z })
    g.engineConfig.camera.zoom = s.zoom
    g.renderer.iso.target.set(p.x, p.y + g.engineConfig.camera.focusHeight, p.z)
    g.ui.cinema.value = true
  }, spot)
  await settle(page, 1500)
}

/** The trees drawn with nodes from here on, or with GLSL again; the batches are made anew for it. */
async function drawWith(page, nodes) {
  await page.evaluate((on) => globalThis.game.config.setMany('engine', { 'render.nodes.leaves': on }), nodes)
  await page.waitForFunction(
    (on) => {
      const kinds = [...globalThis.game.renderer.entityRenderer.batches.byKey.values()].map((b) => !!b.mesh.material.isNodeMaterial)
      return kinds.length > 0 && kinds.includes(true) === on
    },
    nodes,
    { timeout: TIMEOUT },
  )
}

/** In the page: the rounds of one scene. Each switch takes a part away and returns what puts it back. */
async function draw({ rounds, frames, parts, first }) {
  const g = globalThis.game
  const r = g.renderer
  const gl = r.renderer.getContext()
  const pixel = new Uint8Array(4)
  const middle = (values) => [...values].sort((a, b) => a - b)[values.length >> 1]

  const ground = []
  const plants = []
  r.scene.traverse((o) => {
    if (o.name === 'plants') plants.push(o)
    else if (o.isMesh && o.material === r.chunks.land.now) ground.push(o)
  })
  // what stands about: the trees, and the rest (things, furniture, houses); each with its copy that fades or has holes in it
  const { batches } = r.entityRenderer
  const wood = new Set()
  for (const e of g.entities.world.with('tree', 'model'))
    for (const piece of batches.bySpec.get(e.model) ?? []) for (const b of [piece.batch, piece.lodBatch, piece.cards]) if (b) wood.add(b)
  for (const copies of [batches.transitions, batches.thinned]) for (const [of, copy] of copies) if (wood.has(of)) wood.add(copy)
  const every = [...batches.byKey.values(), ...batches.transitions.values(), ...batches.thinned.values()]
  const trees = every.filter((b) => wood.has(b)).map((b) => b.mesh)
  const things = every.filter((b) => !wood.has(b)).map((b) => b.mesh)
  // (the game writes `layers` and `visible` anew every frame, so a part is taken away by its material)
  const made = []
  const wear = (list, make, first = Infinity) => {
    const others = new Map()
    const other = (m) => {
      if (!others.has(m)) {
        others.set(m, make(m))
        if (others.get(m) !== m) made.push(others.get(m))
      }
      return others.get(m)
    }
    return () => {
      const was = list.map((o) => o.material)
      for (const o of list) o.material = Array.isArray(o.material) ? o.material.slice(0, first).map(other) : other(o.material)
      return () => list.forEach((o, i) => (o.material = was[i]))
    }
  }
  // Every vertex where the game puts it (the roll of the world, the wind, the leaves), and three's own shader for the pixels:
  // what a part saves is what our code for its pixels costs. (Glass stays: it would not be seen through.)
  const plain = (m) => {
    if (m.transparent) return m
    const p = m.clone()
    p.onBeforeCompile = (shader, renderer) => {
      const bare = shader.fragmentShader
      m.onBeforeCompile(shader, renderer)
      shader.fragmentShader = bare
    }
    p.customProgramCacheKey = () => `plain|${m.customProgramCacheKey()}`
    return p
  }
  const none = (m) => Object.assign(m.clone(), { visible: false })
  const set = (values) => () => {
    const was = Object.fromEntries(Object.keys(values).map((path) => [path, path.split('.').reduce((o, key) => o[key], g.engineConfig)]))
    g.config.setMany('engine', values)
    return () => g.config.setMany('engine', was)
  }
  const all = {
    pixels: set({ 'render.maxPixels': Math.min(g.engineConfig.render.maxPixels, g.engineConfig.render.fewer ? g.engineConfig.render.fewerPixels : 40) / 2 }),
    trees: wear(trees, plain),
    things: wear(things, plain),
    // (on a winter's day two more draw its whole snow beforehand: with three's own shader they would draw all of it again)
    ground: wear(ground, plain, 2),
    plants: wear(plants, none),
    softness: set({ 'render.softShadows': false }),
    shadows: set({ 'render.shadows': false }),
    // (the canvas no bigger than the picture: nothing to stretch)
    stretch: set({ 'render.screen.pixels': 0.5 }),
    ao: set({ 'fx.ao.enabled': false }),
    effects: set({ 'fx.ao.enabled': false, 'fx.bloom.enabled': false, 'fx.haze.enabled': false, 'fx.smaa': false }),
  }
  const wanted = parts === 'all' ? Object.keys(all) : parts.split(',').filter(Boolean)
  const unknown = wanted.filter((name) => !all[name])
  if (unknown.length) throw new Error(`no part ${unknown.join(', ')}; there are ${Object.keys(all).join(', ')}`)
  const empty = Object.entries({ trees, things, ground, plants }).filter(([name, list]) => wanted.includes(name) && !list.length)
  if (empty.length) throw new Error(`nothing found of ${empty.map(([name]) => name).join(', ')}: has the renderer changed?`)
  const variants = { base: () => () => {}, ...Object.fromEntries(wanted.map((name) => [name, all[name]])) }

  // the game's loop is held at its next frame, and that one is drawn from here on
  const own = r.render
  const context = await new Promise((done, fail) => {
    // (a system that throws is switched off by the game, and there would never be another frame)
    setTimeout(() => fail(new Error('the game draws no more')), 30_000)
    r.render = (c) => {
      own.call(r, c)
      done({ ...c })
    }
  })
  r.render = () => {}
  const nap = (ms) => new Promise((done) => setTimeout(done, ms))
  const one = () => {
    const from = performance.now()
    own.call(r, context)
    const sent = performance.now()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel) // waits for the GPU
    return [performance.now() - from, sent - from]
  }
  const some = async (count) => {
    await nap(4)
    const drawn = Array.from({ length: count }, one)
    return { ms: middle(drawn.map((d) => d[0])), cpu: middle(drawn.map((d) => d[1])) }
  }
  try {
    const got = Object.fromEntries(Object.keys(variants).map((name) => [name, { ms: [], cpu: [], calls: 0, triangles: 0 }]))
    // all of them once uncounted: the shaders are linked, the chip is at its full clock and as warm as it will be
    for (const take of Object.values(variants)) {
      const back = take()
      await some(first ? 8 : 3)
      back()
    }
    for (const until = performance.now() + (first ? 2000 : 700); performance.now() < until;) await some(8)
    for (let round = 0; round < rounds; round++) {
      const names = Object.keys(variants)
      for (const name of round % 2 ? names.reverse() : names) {
        const back = variants[name]()
        await some(3)
        const { ms, cpu } = await some(frames)
        const { calls, triangles } = r.frameStats()
        back()
        got[name].ms.push(ms)
        got[name].cpu.push(cpu)
        Object.assign(got[name], { calls, triangles })
      }
    }
    const about = gl.getExtension('WEBGL_debug_renderer_info')
    // (what the scene is drawn with, and the canvas it is stretched over)
    const { width, height } = r.resolution?.drawn ?? r.renderer.domElement
    const canvas = [r.renderer.domElement.width, r.renderer.domElement.height]
    const residents = [...g.entities.world.with('villager')].length
    return {
      residents,
      zoom: g.engineConfig.camera.zoom,
      gpu: String(gl.getParameter(about ? about.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      buffer: [width, height],
      canvas,
      glError: gl.getError(),
      got,
    }
  } finally {
    r.render = own
    for (const m of made) m.dispose()
  }
}

const short = (n) => Number(n.toFixed(2))

/** All visits of a place together. */
function sceneOf(quality, spot, visits) {
  const all = (part, what) => visits.flatMap((v) => v.got[part][what])
  const middle = (part, what) => Math.round(median(visits.map((v) => v.got[part][what])))
  const without = Object.keys(visits[0].got).filter((part) => part !== 'base')
  const sum = summary(all('base', 'ms'), Object.fromEntries(without.map((part) => [part, all(part, 'ms')])))
  const { buffer, canvas, residents, zoom } = visits[0]
  return {
    quality,
    spot,
    ms: short(sum.ms),
    spread: Number(sum.spread.toFixed(3)),
    cpu: short(median(all('base', 'cpu'))),
    buffer,
    canvas,
    calls: middle('base', 'calls'),
    triangles: middle('base', 'triangles'),
    residents,
    zoom,
    rounds: all('base', 'ms').map(short),
    ...(without.length && {
      parts: Object.fromEntries(
        without.map((part) => [
          part,
          { ms: short(sum.parts[part].ms), saves: short(sum.parts[part].saves), calls: middle(part, 'calls'), triangles: middle(part, 'triangles') },
        ]),
      ),
    }),
  }
}

function say(s) {
  const name = `${s.quality} ${s.spot}`.padEnd(22)
  const wide = s.spread > 2 * NOISE ? `  ! rounds ${(s.spread * 100).toFixed(0)} % apart` : ''
  console.log(
    `${name} ${s.ms.toFixed(1).padStart(6)} ms (${s.cpu.toFixed(1)} the script)   ${s.buffer.join('×')}${String(s.canvas) === String(s.buffer) ? '' : ` onto ${s.canvas.join('×')}`}, ${s.calls} calls, ${s.triangles} triangles${wide}`,
  )
  for (const [part, p] of Object.entries(s.parts ?? {}).sort((a, b) => b[1].saves - a[1].saves))
    console.log(`  without ${part.padEnd(9)} ${p.ms.toFixed(1).padStart(6)} ms, shorter by ${p.saves.toFixed(1)}`)
}

mkdirSync(dirname(out), { recursive: true })
try {
  for (const [quality, when] of qualities.flatMap((q) => times.map((t) => [q, t]))) {
    const page = await island(quality, when)
    const spots = await spotsOf(page)
    const ways = opts.nodes ? [false, true] : [false]
    const seen = Object.fromEntries(places.map((spot) => [spot, ways.map(() => [])]))
    for (let visit = 0; visit < opts.visits; visit++) {
      if (visit > 0 && opts.apart) await page.waitForTimeout(opts.apart * 1000)
      for (const spot of places) {
        if (!spots[spot]) throw new Error(`this island has no ${spot}`)
        // (there and back: what changes evenly with time falls on both)
        for (const nodes of visit % 2 ? [...ways].reverse() : ways) {
          if (opts.nodes) await drawWith(page, nodes)
          await stand(page, spots[spot])
          for (const { name, cpu: share } of others()) result.others[name] = Math.max(result.others[name] ?? 0, share)
          const drawn = await page.evaluate(draw, { rounds: opts.rounds, frames: opts.frames, parts: opts.parts, first: visit === 0 })
          if (drawn.glError) throw new Error(`WebGL error ${drawn.glError} while drawing ${quality} ${spot}`)
          seen[spot][Number(nodes)].push(drawn)
        }
      }
    }
    for (const spot of places) {
      for (const nodes of ways) {
        result.scenes.push(sceneOf(quality, `${spot}${when === 'noon' ? '' : `, ${when}`}${nodes ? ', nodes' : ''}`, seen[spot][Number(nodes)]))
        say(result.scenes.at(-1))
      }
      result.gpu = seen[spot][0][0].gpu
      writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
    }
    await page.context().close()
  }
} finally {
  await browser.close()
}
const rivals = Object.entries(result.others).map(([name, share]) => `${name} ${share} %`)
if (rivals.length) console.log(`  ! the machine is not idle: ${rivals.join(', ')}`)
console.log(`frame: ${out}`)
if (existsSync(BASELINE) && read(BASELINE).cpu === cpu) tell(read(BASELINE), result)
