/**
 * The sky, a room's backdrop and the sun's patch on its floor made of nodes draw what the GLSL ones do, point by point
 * (as nodes.e2e.ts has it for what stands in the scene). No island is made: a page of its own, bundled here.
 */
import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Look } from './nodes/sky'

declare const compare: (look: Look) => Promise<{ mean: number; most: number; colours: number; programs: number[]; pictures: string[] }>

const LOOKS: Record<string, Look> = {
  'a clear day with the sun': { sky: { sun: true } },
  'the sun behind clouds': { sky: { sun: true, clouds: true } },
  'a misty day': { sky: { sun: true, clouds: true, fog: 0.8 } },
  'a night with a growing moon and stars': { sky: { moon: 0.2, stars: true } },
  'a night with a full moon on the wane': { sky: { moon: 0.6, stars: true } },
  'the moon and the stars behind clouds': { sky: { moon: 0.45, stars: true, clouds: true } },
  'what is below the horizon': { sky: { sun: true, clouds: true, under: true } },
  'a backdrop': { backdrop: true },
  'the light of a plain window': { patch: {} },
  'the light of a window with panes': { patch: { panes: [2, 3] } },
  'the light through blinds': { patch: { panes: [2, 2], blinds: 4 } },
  'the light through leaves, on a bent world': { patch: { panes: [2, 2], blinds: 3, leaves: 0.8, curve: 0.01 } },
}
for (const [name, look] of Object.entries(LOOKS)) LOOKS[`${name} (into a picture of its own)`] = { ...look, into: true }
Object.assign(LOOKS, {
  'the sky now on the canvas, now in a picture': { sky: { sun: true, clouds: true }, turns: true },
  'the light of windows now on the canvas, now in a picture': { patch: { panes: [2, 2], blinds: 3, leaves: 0.8 }, turns: true },
  'a backdrop now in a picture, now on the canvas': { backdrop: true, into: true, turns: true },
})

/** How far apart the two may be, on average and anywhere (of 255): the dimmest stars are rounded otherwise here and there, all else is the same. */
const APART = { mean: 0.0003, most: 1.5 }

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/sky.ts'), formats: ['iife'], name: 'page' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})

for (const [name, look] of Object.entries(LOOKS))
  test(`node materials draw what the GLSL ones do: ${name}`, async ({ page }) => {
    const said: string[] = []
    page.on('pageerror', (e) => said.push(e.message))
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && said.push(m.text()))
    await page.addScriptTag({ content: code })
    const { mean, most, colours, programs, pictures } = await page.evaluate((l) => compare(l), look)
    test.info().annotations.push({ type: 'apart', description: `${mean.toFixed(6)} ${most.toFixed(4)}` })
    for (const [i, picture] of pictures.entries())
      await test.info().attach(['glsl', 'nodes'][i]!, { body: Buffer.from(picture.split(',')[1]!, 'base64'), contentType: 'image/png' })
    expect(said).toEqual([])
    expect(colours).toBeGreaterThan(100)
    expect(programs[1], 'rooms and pictures share their programs as they do in GLSL').toBe(programs[0])
    expect(mean).toBeLessThan(APART.mean)
    expect(most).toBeLessThan(APART.most)
  })
