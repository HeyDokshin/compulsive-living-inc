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
    expect(said).toEqual([])
    expect(colours).toBeGreaterThan(100)
    // (a tenth of a unit of 255; at the edges of shadows, worked out for each pixel and not at the corners, a little more)
    expect(mean).toBeLessThan(0.1)
    expect(far).toBeLessThan(0.002)
  })
