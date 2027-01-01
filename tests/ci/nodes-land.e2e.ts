/**
 * The island's plain land by nodes looks as by the GLSL of the game, season by season, with the game's own materials
 * (nodes/land.ts, which tools/webgpu.mjs measures as well).
 */
import { expect, test } from '@playwright/test'
import JSON5 from 'json5'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Land, Season } from './nodes/land'
import type { Way } from './nodes/noon'

declare const start: (land: object) => Promise<{ picture(): Promise<string> }>

const [W, H] = [480, 270]
const materials: unknown[] = Object.values(JSON5.parse<Record<string, unknown[]> | unknown[]>(readFileSync('content/core/materials.json5', 'utf8'))).flat()
/**
 * `least`: how many colours it has, that all it is about is really there. `by`: drawn by nodes in which way (WebGPU itself wants
 * a real card: tools/webgpu.mjs compares it, before it measures).
 */
const LOOKS: Record<string, { season: Season; least: number; shadows?: boolean; by?: Way; more?: Land['more'] }> = {
  summer: { season: 'summer', least: 2000 },
  autumn: { season: 'autumn', least: 2000 },
  winter: { season: 'winter', least: 500 },
  thaw: { season: 'thaw', least: 2000 },
  'summer, with soft shadows': { season: 'summer', least: 2000, shadows: true },
  'winter, with soft shadows': { season: 'winter', least: 500, shadows: true },
  'summer, by the new renderer': { season: 'summer', least: 2000, shadows: true, by: 'webgl2' },
  'winter, by the new renderer': { season: 'winter', least: 500, shadows: true, by: 'webgl2' },
  'materials without normals, in a thaw': { season: 'thaw', least: 2000, more: { plain: 'normals' } },
  'no detail at all': { season: 'autumn', least: 500, more: { plain: 'detail' } },
  'tints, blown leaves, a rough path': { season: 'autumn', least: 2000, more: { tinted: true, plain: 'normals' } },
  'steep leaves and trails': { season: 'autumn', least: 2000, more: { steep: true } },
  'steep snow': { season: 'winter', least: 500, more: { steep: true } },
  'places with no material': { season: 'autumn', least: 2000, more: { odd: true } },
  'land of two levels of weather': { season: 'thaw', least: 2000, more: { both: true } },
  'other lists later': { season: 'summer', least: 2000, more: { later: true } },
  'no light from the sky itself': { season: 'thaw', least: 1000, more: { dark: true } },
  'bounced light between two bakes': { season: 'thaw', least: 2000, more: { bounced: true } },
}
/** What a card drawn by the processor says of itself. */
const QUIET = /GPU stall|KHR_parallel_shader_compile/

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '@shared': resolve('src/shared') } },
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/land.ts'), formats: ['iife'], name: 'page' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})

for (const [name, { season, least, shadows = false, by = 'nodes', more }] of Object.entries(LOOKS))
  test(`plain land by nodes looks as by GLSL: ${name}`, async ({ page }) => {
    const said: string[] = []
    page.on('pageerror', (e) => said.push(e.message))
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !QUIET.test(m.text()) && said.push(m.text()))
    await page.addScriptTag({ content: code })
    const pictures: string[] = []
    for (const way of ['glsl', by] satisfies Way[]) {
      const told = { way, width: W, height: H, season, materials, detail: 128, shadows, more }
      pictures.push(await page.evaluate(async (all) => (await start(all)).picture(), told))
      await test.info().attach(way, { body: Buffer.from(pictures.at(-1)!.split(',')[1]!, 'base64'), contentType: 'image/png' })
    }
    const { mean, far, colours } = await page.evaluate(async (urls) => {
      const [a, b] = await Promise.all(
        urls.map(async (url) => {
          const image = await createImageBitmap(await (await fetch(url)).blob())
          const to = new OffscreenCanvas(image.width, image.height).getContext('2d')!
          to.drawImage(image, 0, 0)
          return to.getImageData(0, 0, image.width, image.height).data
        }),
      )
      let [sum, far] = [0, 0]
      const seen = new Set<number>()
      for (let i = 0; i < a!.length; i += 4) {
        const by = [0, 1, 2].map((k) => Math.abs(a![i + k]! - b![i + k]!))
        sum += by[0]! + by[1]! + by[2]!
        if (Math.max(...by) > 3) far++
        seen.add((a![i]! << 16) | (a![i + 1]! << 8) | a![i + 2]!)
      }
      return { mean: sum / ((a!.length / 4) * 3), far: far / (a!.length / 4), colours: seen.size }
    }, pictures)
    test.info().annotations.push({ type: 'apart', description: `${mean.toFixed(5)} ${far.toFixed(6)} ${colours}` })
    expect(said).toEqual([])
    expect(colours).toBeGreaterThan(least)
    expect(mean).toBeLessThan(0.0002)
    expect(far).toBe(0)
  })
