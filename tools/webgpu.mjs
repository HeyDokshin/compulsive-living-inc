#!/usr/bin/env node
/**
 * What WebGPU and node materials give, each way of drawing in a page of its own, measured by turns.
 *
 *   node tools/webgpu.mjs                              a wood of the game's own trees (HEY-337): three's new renderer through WebGPU and WebGL2
 *   node tools/webgpu.mjs --scene land                 plain land (HEY-266): those two, and the renderer of the game with its GLSL and with nodes
 *   node tools/webgpu.mjs --scene crowd                as many draws as a frame of the game has, each of next to nothing: what the script costs
 *   … --of frame,twice,scene,shadows                   of the crowd: all of the frame, twice of all, the scene alone, the scene and the sun's map
 *   npm run m1 -- node tools/webgpu.mjs …              on the second Mac
 *   … --season summer,winter                           of the land, one after another: summer, autumn, winter, thaw
 *   … --season summer+rain,winter+night                the same when it rains, by night with the lamps lit, or both (wet snow: thaw+rain)
 *   … --banks 1, --shore 1                             of the land: terraces with their banks, or a shore with its water, not the plain lawn
 *   … --shadows 0                                      of the land, without the sun's shadows on it
 *   … --less 1 --runs 0                                of the land: by the part of WebGPU old phones have, the pictures alone
 *   … --starts 3 --runs 4 --frames 30 --pixels 3       the browser is started anew so many times: the starts differ more than the runs
 *   … --every 1 --rest 12                              as in play: a pause before each frame, and the machine does not run at its full speed
 *   … --every 8 --shots <dir> --detail 512             frames between two waits for the card; the pictures; texels of a tile of the land
 *
 * The card is waited for once in some frames: after every one it has too little to do to run at its full speed, and the numbers
 * tell of that instead (HEY-266). 3 megapixels are what the game draws on High; who wins depends on them, so tell them with the
 * number. What the nodes cost and what WebGPU gives are two things: each is told by itself.
 */
import { chromium } from '@playwright/test'
import JSON5 from 'json5'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'

const opts = {
  scene: 'wood',
  season: 'summer,winter',
  of: 'frame,twice,scene,shadows',
  shadows: 1,
  banks: 0,
  shore: 0,
  less: 0,
  starts: 3,
  runs: 4,
  frames: 30,
  every: 8,
  rest: 0,
  pixels: 0,
  detail: 512,
  shots: '',
}
const args = process.argv.slice(2)
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].replace(/^--/, '')
  if (!(key in opts) || args[i + 1] === undefined) {
    console.error(`webgpu: there are --${Object.keys(opts).join(' <…>, --')} <…>`)
    process.exit(1)
  }
  opts[key] = typeof opts[key] === 'string' ? args[i + 1] : Number(args[i + 1])
}
const stop = (why) => {
  console.error(`webgpu: ${why}`)
  process.exit(1)
}
/** The least each number may be. */
const LEAST = { shadows: 0, banks: 0, shore: 0, less: 0, starts: 1, runs: 0, frames: 1, every: 1, rest: 0, pixels: 0, detail: 1 }
for (const [key, least] of Object.entries(LEAST)) if (!(opts[key] >= least && opts[key] < Infinity)) stop(`--${key} is a number, ${least} or more`)
const SEASONS = ['summer', 'autumn', 'winter', 'thaw']
const WEATHER = { rain: { wet: 'rain' }, night: { lamps: 'clustered' } }
const seasons = opts.season.split(',').map((name) => [name, ...name.split('+')])
if (seasons.some(([, season, ...more]) => !SEASONS.includes(season) || more.some((m) => !(m in WEATHER))))
  stop(`the seasons are ${SEASONS.join(', ')}, each with +${Object.keys(WEATHER).join(', +')} or without`)
/** Of the crowd: the whole frame of the game, twice as much of all in it, and parts of it. */
const PARTS = { frame: {}, twice: { times: 2 }, scene: { shadows: false, post: false }, shadows: { post: false } }
const parts = opts.of.split(',')
if (parts.some((p) => !(p in PARTS))) stop(`--of is some of ${Object.keys(PARTS).join(', ')}`)
const middle = (list) => {
  const sorted = [...list].sort((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}
const read = (file) => JSON5.parse(readFileSync(file, 'utf8'))
const listed = (json) => (Array.isArray(json) ? json : Object.values(json).flat())
/**
 * Each: the page's code, the ways to draw it, how far their pictures may be from the first one's (on average, of 255: a little
 * more, and something is left out of one of them), what it is told, by the name of the look.
 */
const SCENES = {
  wood: {
    entry: 'tests/ci/nodes/forest.ts',
    ways: ['webgl2', 'webgpu'],
    alike: 0.02,
    looks: () => {
      const kinds = listed(read('content/nature/models.json5')).filter((m) => ['round', 'broad', 'oak', 'birch', 'fir', 'pine'].includes(m.mesh?.node))
      return { wood: { kinds: kinds.map((m) => m.mesh) } }
    },
  },
  land: {
    entry: 'tests/ci/nodes/land.ts',
    ways: ['glsl', 'nodes', 'webgl2', 'webgpu'],
    alike: 0.02,
    looks: () => {
      const materials = listed(read('content/core/materials.json5'))
      const banks = opts.shore ? { banks: 'shore' } : opts.banks ? { banks: 'all' } : {}
      const told = { materials, detail: opts.detail, shadows: !!opts.shadows, less: !!opts.less }
      return Object.fromEntries(
        seasons.map(([name, season, ...weather]) => [name, { ...told, season, more: Object.assign({}, banks, ...weather.map((w) => WEATHER[w])) }]),
      )
    },
  },
  crowd: {
    entry: 'tests/ci/nodes/crowd.ts',
    ways: ['glsl', 'nodes', 'webgl2', 'webgpu'],
    // (so small a picture is all edges, and where one falls right on a dot the two ways of the card differ)
    alike: 0.05,
    // (the card is to have next to nothing to do: the script is what it is about)
    pixels: 0.1,
    // (and the script itself to be at its full speed: some hundred frames till then)
    warm: 50,
    looks: () => Object.fromEntries(parts.map((part) => [part, PARTS[part]])),
  },
}
const scene = SCENES[opts.scene]
if (!scene) {
  stop(`the scenes are ${Object.keys(SCENES).join(', ')}`)
}

const built = await build({
  configFile: false,
  logLevel: 'error',
  resolve: { alias: { '@shared': resolve('src/shared') } },
  build: { write: false, minify: true, lib: { entry: resolve(scene.entry), formats: ['iife'], name: 'page' } },
})
const files = {
  '/': ['text/html', '<!doctype html><title>wood</title><script src="/page.js"></script>'],
  '/page.js': ['text/javascript', built[0].output[0].code],
  '/trees.glb': ['model/gltf-binary', readFileSync('content/nature/models/trees.glb')],
  '/trees_fine.glb': ['model/gltf-binary', readFileSync('content/nature/models/trees_fine.glb')],
}
// (an even number of rows: WebGPU counts them from the top, and the card works out slopes by pairs of them)
const height = 2 * Math.round(Math.sqrt(((opts.pixels || scene.pixels || 3) * 1e6 * 9) / 16) / 2)
const width = Math.round((height * 16) / 9)

/** The way each is set against, and what the difference tells. */
const AGAINST = [
  ['nodes', 'glsl', 'nodes instead of GLSL, the renderer of the game'],
  ['webgpu', 'webgl2', 'WebGPU instead of WebGL2, the same nodes, the new renderer'],
  ['webgpu', 'nodes', 'WebGPU instead of the renderer of the game, the same nodes'],
  ['webgpu', 'glsl', 'both together'],
]
const pad = (way) => way.padEnd(6)

const started = () =>
  chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--ignore-gpu-blocklist',
      '--enable-unsafe-webgpu',
      '--disable-frame-rate-limit',
      '--disable-gpu-vsync',
      '--disable-renderer-backgrounding',
      '--disable-background-timer-throttling',
    ],
  })
/** How far each picture is from the first. */
const apart = (page, shots) =>
  page.evaluate(async (urls) => {
    const [first, ...others] = await Promise.all(
      urls.map(async (url) => {
        const image = await createImageBitmap(await (await fetch(url)).blob())
        const to = new OffscreenCanvas(image.width, image.height).getContext('2d')
        to.drawImage(image, 0, 0)
        return to.getImageData(0, 0, image.width, image.height).data
      }),
    )
    return others.map((other) => {
      let [sum, most] = [0, 0]
      for (let i = 0; i < first.length; i++) {
        const by = Math.abs(first[i] - other[i])
        sum += by
        if (by > most) most = by
      }
      // (of the three colours: nothing is see-through)
      return { mean: sum / (first.length * 0.75), most }
    })
  }, shots)

/** One start of the browser: the middle time of a frame by each way, and of the script in it. */
async function measure(name, told, nth) {
  const browser = await started()
  /** What the card or the page complained of: the numbers mean nothing then. */
  const said = []
  const whole = () => {
    if (said.length) throw new Error(said.slice(0, 3).join('\n'))
  }
  try {
    const pages = {}
    for (const way of scene.ways) {
      const page = await browser.newPage()
      page.on('pageerror', (e) => said.push(`${way}: ${e.message.slice(0, 600)}`))
      page.on('console', (m) =>
        m.type() === 'error' ? said.push(`${way}: ${m.text().slice(0, 1200)}`) : m.type() === 'warning' && console.warn(`${way}:`, m.text().slice(0, 300)),
      )
      // (the browser gives WebGPU to a page it trusts only, one of this machine; and a fine clock to one that is by itself)
      const headers = { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' }
      await page.route('**/*', (route) => {
        const file = files[new URL(route.request().url()).pathname]
        return file ? route.fulfill({ contentType: file[0], body: file[1], headers }) : route.abort()
      })
      await page.goto('http://localhost:4999/')
      await page.evaluate(async (all) => void (globalThis.drawn = await start(all)), { ...told, way, webgpu: way === 'webgpu', width, height })
      pages[way] = page
    }
    const draw = (way, count, every) => pages[way].evaluate(([n, k, rest]) => globalThis.drawn.draw(n, k, rest), [count, every, opts.rest])
    const weight = {}
    for (const way of scene.ways) {
      const { calls, triangles } = await draw(way, 5, opts.every)
      weight[way] = `${calls} calls, ${triangles} triangles`
    }
    whole()
    if (new Set(Object.values(weight)).size > 1) throw new Error(`they do not all draw the same: ${JSON.stringify(weight)}`)
    if (nth === 0) {
      console.log(`\n== ${name}, ${width}×${height}, ${weight[scene.ways[0]]}`)
      const shots = []
      for (const way of scene.ways) shots.push(await pages[way].evaluate(() => globalThis.drawn.picture()))
      if (opts.shots) {
        mkdirSync(opts.shots, { recursive: true })
        for (const [i, way] of scene.ways.entries()) writeFileSync(resolve(opts.shots, `${name}-${way}.png`), Buffer.from(shots[i].split(',')[1], 'base64'))
      }
      const far = await apart(pages[scene.ways[0]], shots)
      console.log(`from ${scene.ways[0]} (of 255): ${far.map(({ mean, most }, i) => `${scene.ways[i + 1]} ${mean.toFixed(3)}, at most ${most}`).join('; ')}`)
      if (far.some(({ mean }) => mean > scene.alike)) throw new Error('the pictures are not the same')
    }
    if (opts.runs && scene.warm) for (const way of scene.ways) await draw(way, scene.warm, opts.every)
    const got = Object.fromEntries(scene.ways.map((way) => [way, { ms: [], cpu: [] }]))
    for (let run = 0; run < opts.runs; run++)
      for (const way of run % 2 ? scene.ways.toReversed() : scene.ways) {
        await draw(way, 2, opts.every)
        const { ms, cpu, calls, triangles } = await draw(way, Math.ceil(opts.frames / opts.every ** 0.5), opts.every)
        if (`${calls} calls, ${triangles} triangles` !== weight[way]) throw new Error(`${way} draws something else now: ${calls} calls, ${triangles} triangles`)
        got[way].ms.push(middle(ms))
        got[way].cpu.push(middle(cpu))
      }
    whole()
    return opts.runs ? Object.fromEntries(scene.ways.map((way) => [way, { ms: middle(got[way].ms), cpu: middle(got[way].cpu) }])) : null
  } finally {
    await browser.close()
  }
}

for (const [name, told] of Object.entries(scene.looks())) {
  const starts = []
  for (let i = 0; i < (opts.runs ? opts.starts : 1); i++) starts.push(await measure(name, told, i))
  if (!opts.runs) continue
  for (const way of scene.ways) {
    const ms = starts.map((s) => s[way].ms)
    console.log(
      `  ${pad(way)}  ${middle(ms).toFixed(2)} ms, the script ${middle(starts.map((s) => s[way].cpu)).toFixed(2)}   by starts ${ms.map((v) => v.toFixed(2)).join(' ')}`,
    )
  }
  for (const [way, other, what] of AGAINST) {
    if (!scene.ways.includes(other)) continue
    const by = starts.map((s) => (s[way].ms / s[other].ms - 1) * 100)
    const more = middle(starts.map((s) => s[way].cpu - s[other].cpu))
    console.log(
      `  ${middle(by) > 0 ? '+' : ''}${middle(by).toFixed(1)} %  ${what}   by starts ${by.map((v) => v.toFixed(1)).join(', ')}; the script ${more > 0 ? '+' : ''}${more.toFixed(2)} ms`,
    )
  }
}
