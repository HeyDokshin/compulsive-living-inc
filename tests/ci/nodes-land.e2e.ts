/**
 * The island's land by nodes, plain, with its banks and with a shore, looks as by the GLSL of the game: in every season, in rain and by night at the lamps, with the game's own materials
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
 * a real card: tools/webgpu.mjs compares it, before it measures). `real`: with the edge of a trail on a bank as wide as it really is.
 */
const LOOKS: Record<string, { season: Season; least: number; shadows?: boolean; by?: Way; real?: boolean; more?: Land['more'] }> = {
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
  'banks in summer': { season: 'summer', least: 2000, shadows: true, more: { banks: 'all' } },
  'banks in autumn': { season: 'autumn', least: 2000, more: { banks: 'all' } },
  'banks in winter': { season: 'winter', least: 500, shadows: true, more: { banks: 'all' } },
  'banks in a thaw': { season: 'thaw', least: 2000, more: { banks: 'all' } },
  'stones of a bank': { season: 'summer', least: 2000, more: { banks: 'close' } },
  'a pit dug in a bank': { season: 'summer', least: 2000, more: { banks: 'pit' } },
  'banks of turf without a material': { season: 'summer', least: 2000, more: { banks: 'close', bald: true } },
  'trails over a bank': { season: 'autumn', least: 2000, real: true, more: { banks: 'all' } },
  'caps of snow on a bank': { season: 'thaw', least: 2000, more: { banks: 'close' } },
  'banks without normals': { season: 'summer', least: 2000, more: { banks: 'close', plain: 'normals' } },
  'banks, by the new renderer': { season: 'summer', least: 2000, shadows: true, by: 'webgl2', more: { banks: 'all' } },
  'banks in winter, by the new renderer': { season: 'winter', least: 500, shadows: true, by: 'webgl2', more: { banks: 'all' } },
  'rain on the lawn': { season: 'summer', least: 2000, shadows: true, more: { wet: 'rain' } },
  'after the rain, in spots that stay wet': { season: 'summer', least: 2000, more: { wet: 'after', bounced: true } },
  'rain without sheen': { season: 'autumn', least: 2000, more: { wet: 'rain', sheen: 'none' } },
  'rain, its highlights broadened': { season: 'summer', least: 2000, more: { wet: 'rain', sheen: 'soft' } },
  'rain on leaves and a rough path': { season: 'autumn', least: 2000, more: { wet: 'rain', tinted: true, plain: 'normals' } },
  'rain by the new renderer': { season: 'summer', least: 2000, shadows: true, by: 'webgl2', more: { wet: 'rain' } },
  'lamps by night': { season: 'summer', least: 1000, more: { lamps: 'clustered' } },
  'all lamps, in the rain': { season: 'summer', least: 1000, more: { lamps: 'all', wet: 'rain', sheen: 'soft' } },
  'lamps where there is no weather': { season: 'summer', least: 1000, more: { lamps: 'clustered', wet: 'rain', indoors: true } },
  'the few lamps that matter, in the rain': { season: 'summer', least: 1000, more: { lamps: 'top', wet: 'rain' } },
  'lamps on snow': { season: 'winter', least: 500, more: { lamps: 'clustered' } },
  'sleet by night': { season: 'thaw', least: 1000, more: { lamps: 'clustered', wet: 'rain' } },
  'sleet by night, by the new renderer': { season: 'thaw', least: 1000, by: 'webgl2', more: { lamps: 'clustered', wet: 'rain' } },
  'banks in the rain': { season: 'summer', least: 2000, shadows: true, more: { banks: 'all', wet: 'rain' } },
  'banks by night, in the rain': { season: 'autumn', least: 1000, more: { banks: 'all', wet: 'rain', lamps: 'clustered' } },
  'banks in sleet': { season: 'thaw', least: 2000, more: { banks: 'all', wet: 'rain' } },
  'a shore in summer': { season: 'summer', least: 2000, shadows: true, more: { banks: 'shore' } },
  'a pond': { season: 'summer', least: 2000, more: { banks: 'pond' } },
  'the sea on the sand': { season: 'summer', least: 2000, more: { banks: 'surf', sheen: 'soft' } },
  'a shore in the rain': { season: 'autumn', least: 2000, more: { banks: 'shore', wet: 'rain' } },
  'a shore by night, in the rain': { season: 'summer', least: 1000, more: { banks: 'surf', wet: 'rain', lamps: 'clustered' } },
  'a shore in winter, under ice': { season: 'winter', least: 500, shadows: true, more: { banks: 'shore', ice: 0.7 } },
  'a shore in a thaw': { season: 'thaw', least: 2000, more: { banks: 'pond', ice: 0.3 } },
  'a shore in sleet by night': { season: 'thaw', least: 1000, more: { banks: 'shore', wet: 'rain', lamps: 'all' } },
  'a shore, by the new renderer': { season: 'summer', least: 2000, shadows: true, by: 'webgl2', more: { banks: 'shore' } },
  'a shore in the rain, by the new renderer': { season: 'summer', least: 2000, by: 'webgl2', more: { banks: 'surf', wet: 'rain' } },
  'bounced light between two bakes': { season: 'thaw', least: 2000, more: { bounced: true } },
}
/** What a card drawn by the processor says of itself. */
const QUIET = /GPU stall|KHR_parallel_shader_compile/

/**
 * Where a trail crumbles over the edge of a bank, both ways ask inside a branch how fast a number runs over the screen. For a
 * dot whose neighbour goes another way there is no answer, and a card drawn by the processor gives another one each time. So
 * that edge is of one width here, but for the looks that are of it.
 */
const WIDTHS = { 'max(fwidth(l) * 0.75, 1e-4)': '0.01', 'max(fwidth(left).mul(0.75), 1e-4)': 'float(0.01)' }

const code = { even: '', real: '' }
async function built(even: boolean): Promise<string> {
  const left = new Set(even ? Object.keys(WIDTHS) : [])
  const transform = (text: string): string => {
    let out = text
    for (const [width, one] of Object.entries(WIDTHS))
      if (even && out.includes(width)) {
        out = out.replace(width, one)
        left.delete(width)
      }
    return out
  }
  const [made] = (await build({
    plugins: [{ name: 'even-widths', enforce: 'pre', transform }],
    configFile: false,
    logLevel: 'error',
    resolve: { alias: { '@shared': resolve('src/shared') } },
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/land.ts'), formats: ['iife'], name: 'page' } },
  })) as Rollup.RollupOutput[]
  if (left.size) throw new Error(`no longer in the shaders: ${[...left].join(', ')}`)
  return made!.output[0].code
}
test.beforeAll(async () => void Object.assign(code, { even: await built(true), real: await built(false) }))

for (const [name, { season, least, shadows = false, by = 'nodes', real = false, more }] of Object.entries(LOOKS))
  test(`the land by nodes looks as by GLSL: ${name}`, async ({ page }) => {
    const said: string[] = []
    page.on('pageerror', (e) => said.push(e.message))
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !QUIET.test(m.text()) && said.push(m.text()))
    await page.addScriptTag({ content: real ? code.real : code.even })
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
    expect(mean).toBeLessThan(real ? 0.001 : 0.0002)
    expect(far).toBeLessThanOrEqual(real ? 0.0002 : 0)
  })
