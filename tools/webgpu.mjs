#!/usr/bin/env node
/**
 * What WebGPU gives the island's own trees (HEY-337): a wood of real models with the materials of `render.nodes`, drawn by three's
 * new renderer through WebGPU and through WebGL2 by turns, a page for each (tests/ci/nodes/forest.ts).
 *
 *   node tools/webgpu.mjs                              here
 *   npm run m1 -- node tools/webgpu.mjs                on the second Mac
 *   … --runs 6 --frames 30 --pixels 1.5 --shots <dir>  `shots`: the two pictures, and how far apart they are
 *
 * The card is waited for after each frame, and then once in eight. The two ways to wait are not alike, so a frame with nothing
 * in it is measured too: what is left without it is the drawing.
 */
import { chromium } from '@playwright/test'
import JSON5 from 'json5'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build } from 'vite'

const opts = { runs: 6, frames: 30, pixels: 1.5, shots: '' }
const args = process.argv.slice(2)
for (let i = 0; i < args.length; i += 2) {
  const key = args[i].replace(/^--/, '')
  if (!(key in opts) || args[i + 1] === undefined) {
    console.error(`webgpu: there are --${Object.keys(opts).join(' <…>, --')} <…>`)
    process.exit(1)
  }
  opts[key] = key === 'shots' ? args[i + 1] : Number(args[i + 1])
}
const middle = (list) => {
  const sorted = [...list].sort((a, b) => a - b)
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2
}

const built = await build({
  configFile: false,
  logLevel: 'error',
  resolve: { alias: { '@shared': resolve('src/shared') } },
  build: { write: false, minify: true, lib: { entry: resolve('tests/ci/nodes/forest.ts'), formats: ['iife'], name: 'page' } },
})
const files = {
  '/': ['text/html', '<!doctype html><title>wood</title><script src="/page.js"></script>'],
  '/page.js': ['text/javascript', built[0].output[0].code],
  '/trees.glb': ['model/gltf-binary', readFileSync('content/nature/models/trees.glb')],
  '/trees_fine.glb': ['model/gltf-binary', readFileSync('content/nature/models/trees_fine.glb')],
}
const kinds = JSON5.parse(readFileSync('content/nature/models.json5', 'utf8'))
const list = (Array.isArray(kinds) ? kinds : Object.values(kinds).flat()).filter((m) =>
  ['round', 'broad', 'oak', 'birch', 'fir', 'pine'].includes(m.mesh?.node),
)
const height = Math.round(Math.sqrt((opts.pixels * 1e6 * 9) / 16))
const width = Math.round((height * 16) / 9)

const browser = await chromium.launch({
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
try {
  const pages = {}
  /** What the card or the page complained of: the numbers mean nothing then. */
  const said = []
  const whole = () => {
    if (said.length) throw new Error(said.slice(0, 3).join('\n'))
  }
  for (const way of ['webgl2', 'webgpu']) {
    const page = await browser.newPage()
    page.on('pageerror', (e) => said.push(`${way}: ${e.message.slice(0, 600)}`))
    page.on('console', (m) =>
      m.type() === 'error' ? said.push(`${way}: ${m.text().slice(0, 1200)}`) : m.type() === 'warning' && console.warn(`${way}:`, m.text().slice(0, 300)),
    )
    // (the browser gives WebGPU to a page it trusts only: one of this machine)
    await page.route('**/*', (route) => {
      const file = files[new URL(route.request().url()).pathname]
      return file ? route.fulfill({ contentType: file[0], body: file[1] }) : route.abort()
    })
    await page.goto('http://localhost:4999/')
    await page.evaluate(async (wood) => void (globalThis.wood = await start(wood)), { webgpu: way === 'webgpu', width, height, kinds: list.map((m) => m.mesh) })
    pages[way] = page
  }
  const weight = {}
  const draw = (way, count, every) => pages[way].evaluate(([n, k]) => globalThis.wood.draw(n, k), [count, every])
  for (const way of Object.keys(pages)) {
    const { calls, triangles } = await draw(way, 40, 1)
    weight[way] = calls
    console.log(`${way}  ${width}×${height}, ${calls} calls, ${triangles} triangles`)
  }
  whole()
  if (weight.webgl2 !== weight.webgpu) throw new Error('the two do not draw the same')
  if (opts.shots) {
    mkdirSync(opts.shots, { recursive: true })
    const shots = {}
    for (const way of Object.keys(pages)) {
      shots[way] = await pages[way].evaluate(() => globalThis.wood.picture())
      writeFileSync(resolve(opts.shots, `${way}.png`), Buffer.from(shots[way].split(',')[1], 'base64'))
    }
    const apart = await pages.webgl2.evaluate(async (urls) => {
      const [a, b] = await Promise.all(
        urls.map(async (url) => {
          const image = await createImageBitmap(await (await fetch(url)).blob())
          const to = new OffscreenCanvas(image.width, image.height).getContext('2d')
          to.drawImage(image, 0, 0)
          return to.getImageData(0, 0, image.width, image.height).data
        }),
      )
      return a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length
    }, Object.values(shots))
    console.log(`the pictures are ${apart.toFixed(3)} of 255 apart`)
  }
  for (const every of [1, 8]) {
    const got = { webgl2: [], webgpu: [] }
    const rest = { webgl2: [], webgpu: [] }
    for (let run = 0; run < opts.runs; run++) {
      const ways = Object.keys(pages)
      for (const way of run % 2 ? ways.reverse() : ways) {
        await draw(way, 4, every)
        const { ms, cpu, calls } = await draw(way, Math.ceil(opts.frames / every ** 0.5), every)
        if (calls !== weight[way]) throw new Error(`${way}: ${calls} calls, and ${weight[way]} before: not the same frame`)
        got[way].push({ ms: middle(ms), cpu: middle(cpu) })
        rest[way].push(middle(await pages[way].evaluate(() => globalThis.wood.rest(20))) / every)
      }
    }
    whole()
    const [gl, gpu] = ['webgl2', 'webgpu'].map((way) => ({ ms: middle(got[way].map((g) => g.ms)), cpu: middle(got[way].map((g) => g.cpu)) }))
    console.log(`\nwaiting for the card after ${every === 1 ? 'every frame' : `${every} frames`}`)
    for (const [way, sum] of Object.entries({ webgl2: gl, webgpu: gpu }))
      console.log(`  ${way}  ${sum.ms.toFixed(2)} ms (${sum.cpu.toFixed(2)} the script)   runs ${got[way].map((g) => g.ms.toFixed(1)).join(' ')}`)
    console.log(
      `  WebGPU is ${((1 - gpu.ms / gl.ms) * 100).toFixed(1)} % shorter; by pairs ${got.webgl2.map((g, i) => ((1 - got.webgpu[i].ms / g.ms) * 100).toFixed(1)).join(', ')}`,
    )
    const [r, q] = [middle(rest.webgl2), middle(rest.webgpu)]
    console.log(
      `  the waiting alone: webgl2 ${r.toFixed(2)}, webgpu ${q.toFixed(2)} ms; without it WebGPU is ${((1 - (gpu.ms - q) / (gl.ms - r)) * 100).toFixed(1)} % shorter`,
    )
  }
} finally {
  await browser.close()
}
