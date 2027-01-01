/**
 * The small shared pieces of the shaders as nodes (src/engine/render/nodes: sheen, litZones, microBevel): the numbers they
 * give are those of the game's code and of the GLSL, and the bevel is the same picture. A page of its own, bundled here.
 */
import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Bevel } from './nodes/parts'

declare const say: (piece: string) => { glsl: number; nodes: number; between: number; range: number[] }
declare const bevel: (look: Bevel) => { mean: number; far: number; does: number; pictures: string[] }

/** Of each piece: how many of its four numbers it gives, and how far apart they are at least over all it is asked. */
const PIECES: Record<string, number[]> = {
  'cloth, glaze, highlight, nap': [1, 1, 0.9, 0.15],
  'the shade of a form': [0.8, 0.5],
  'no dimmed house': [0],
  'one dimmed house': [0.5],
  'five of the places taken': [0.5],
  'all the places taken': [0.5],
}

/** `does`: how much the bevel changes the picture at least (of 255, the mean); far off and at no width it does nothing. */
const BEVELS: Record<string, Bevel & { does?: number }> = {
  'close up': { far: 14, width: 0.12, does: 0.2 },
  'very close, with a wide edge': { far: 7, width: 0.25, does: 0.5 },
  'where the edge is about a pixel': { far: 40, width: 0.12, does: 0.01 },
  'far away': { far: 200, width: 0.12 },
  'scaled and turned instances': { far: 32, width: 0.2, many: true, does: 0.1 },
  'on a bent world': { far: 26, width: 0.2, many: true, curve: 0.01, does: 0.1 },
  'seen from within': { far: 14, width: 0.2, both: true, does: 0.2 },
  'by facets': { far: 14, width: 0.2, facets: true, does: 0.2 },
  'made wide later': { far: 14, width: 0, later: 0.2, does: 0.2 },
  'taken away later': { far: 14, width: 0.2, later: 0 },
}

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/parts.ts'), formats: ['iife'], name: 'parts' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})

async function ready(page: Page): Promise<string[]> {
  const said: string[] = []
  page.on('pageerror', (e) => said.push(e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && said.push(m.text()))
  await page.addScriptTag({ content: code })
  return said
}

for (const [name, spread] of Object.entries(PIECES))
  test(`the numbers of the code, in GLSL and in nodes: ${name}`, async ({ page }) => {
    const said = await ready(page)
    const got = await page.evaluate((n) => say(n), name)
    test.info().annotations.push({ type: 'apart', description: JSON.stringify(got) })
    expect(said).toEqual([])
    expect(got.glsl).toBeLessThan(1e-4)
    expect(got.nodes).toBeLessThan(1e-4)
    expect(got.between).toBeLessThan(1e-5)
    for (const [i, least] of spread.entries()) expect(got.range[i]).toBeGreaterThanOrEqual(least)
  })

for (const [name, { does: least = 0, ...look }] of Object.entries(BEVELS))
  test(`the bevel of voxels as nodes is the GLSL one: ${name}`, async ({ page }) => {
    const said = await ready(page)
    const { mean, far, does, pictures } = await page.evaluate((l) => bevel(l), look)
    test.info().annotations.push({ type: 'apart', description: `mean ${mean.toFixed(5)}, ${far} far; the bevel itself ${does.toFixed(3)}` })
    for (const [i, picture] of pictures.entries())
      await test.info().attach(['glsl', 'nodes'][i]!, { body: Buffer.from(picture.split(',')[1]!, 'base64'), contentType: 'image/png' })
    expect(said).toEqual([])
    if (least) expect(does).toBeGreaterThan(least)
    else expect(does).toBeLessThan(0.001)
    expect(mean).toBeLessThan(0.002)
    // (on a real card a point at the very edge of a thing may fall on its other side)
    expect(far).toBeLessThanOrEqual(8)
  })
