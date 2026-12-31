/**
 * Node materials (src/engine/render/nodes) draw what the GLSL ones do: the same scene, drawn by the game's own modules
 * with the one and with the other, point by point. No island is made: a page of its own, bundled here.
 */
import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Look } from './nodes/page'

declare const compare: (look: Look) => Promise<{ mean: number; far: number; colours: number }>

const LOOKS: Record<string, Look> = {
  'plain shadows': {},
  'soft shadows': { soft: true },
  'soft shadows on a bent world': { soft: true, curve: 0.01 },
  '1500 instances in each of two meshes with one material': { soft: true, many: 1500 },
  'instances of different colours': { soft: true, colours: true },
  'fewer samples of the soft shadows': { soft: true, rough: true },
  'standard materials': { kind: 'standard', soft: true, curve: 0.01 },
  'unlit materials': { kind: 'basic', curve: 0.01 },
  'into a picture of its own, as the game draws': { soft: true, into: true },
  'a geometry the game keeps no copy of': { soft: true, cold: true },
  'a lamp that casts shadows': { soft: true, lamp: true },
  'made ready for a room as well before it is seen': { soft: true, rooms: true },
  'unlit, and made ready for a room as well': { kind: 'basic', rooms: true },
  'a shadow map of another size': { soft: true, later: 'size' },
  'soft shadows put off and on again': { soft: true, later: 'softness' },
}

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/page.ts'), formats: ['iife'], name: 'page' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})

for (const [name, look] of Object.entries(LOOKS))
  test(`node materials draw what the GLSL ones do: ${name}`, async ({ page }) => {
    const said: string[] = []
    page.on('pageerror', (e) => said.push(e.message))
    page.on('console', (m) => m.type() === 'error' && said.push(m.text()))
    await page.addScriptTag({ content: code })
    const { mean, far, colours } = await page.evaluate((l) => compare(l), look)
    test.info().annotations.push({ type: 'apart', description: `${mean.toFixed(4)} ${far.toFixed(5)}` })
    expect(said).toEqual([])
    expect(colours).toBeGreaterThan(look.kind === 'basic' ? 2 : 100)
    // (a tenth of a unit of 255; at the edges of shadows, worked out for each pixel and not at the corners, a little more)
    expect(mean).toBeLessThan(0.1)
    expect(far).toBeLessThan(0.002)
  })
