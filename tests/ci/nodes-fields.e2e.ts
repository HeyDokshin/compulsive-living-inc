/**
 * What the weather on surfaces is made of (src/engine/render/nodes: noise, fields, snowCover, puddles, waterLight), over
 * thousands of places of an island: the nodes give the numbers of the GLSL, and both those of the game's code, by which
 * things stand on the snow and splash in puddles. A page of its own, bundled here.
 */
import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Told, Weather } from './nodes/fields'

declare const numbers: (piece: string, weather: Weather, near: number[], corner?: boolean) => Told[]

/** `near`: how far each number may be from the game's code; `spread`: how much it varies at least over the places. */
interface Limits {
  near: number[]
  spread: number[]
  /** The nodes from the GLSL. */
  between?: number[]
  /** Made of hashes: a few places may be off, see STRAYS. */
  hashed?: boolean
}
/**
 * The code hashes in float64, the shaders in float32. A hash is the fraction of a number up to 10 000, so a shader's is off by
 * up to 0.02 at 150 blocks from the middle; the noises are off by that times their steepness, and the rim of snow (0.048 of a
 * drift wide) and of a puddle (0.03) make thirty and fifty times more of it. And where a hash is all but a whole number, it is 0 for the one
 * and 1 for the other: such a cell is another altogether, for the GLSL and for the nodes alike.
 */
const STRAYS = 0.005
/** The nodes do the sums of the GLSL: what is left is a constant multiplied in earlier or later. */
const SAME = 5e-5
/** …of which far off (thousands of blocks), where the hashes are all but noise, more is made. */
const FAR_OFF = 30
/** A picture's numbers: the software card of Chromium is exact, a real one knows the place between two texels to 1/256. */
const picture = () => (test.info().project.name === 'chromium' ? 2e-5 : 0.004)

const PIECES: Record<string, () => Limits> = {
  'hash and noise': () => ({ near: [0.02, 0.02, 0.02, 0.04], spread: [0.99, 0.99, 0.9, 1], hashed: true }),
  'noise with its slope': () => ({ near: [0.02, 0.05, 0.05], spread: [0.9, 2.5, 2.5], hashed: true }),
  'patches with their slope': () => ({ near: [0.04, 0.15, 0.15], spread: [1, 5, 5], hashed: true }),
  'drifts with their slope': () => ({ near: [0.01, 0.01, 0.01], spread: [0.9, 0.9, 0.8], hashed: true }),
  'the picture of noise': () => ({ near: [picture(), picture() * 1.5, picture()], spread: [0.99, 0.99, 0.9] }),
  'the picture of noise with its slope': () => ({ near: [picture(), picture(), picture()], spread: [0.99, 0.95, 0.95] }),
  // (the offset is told from places up to 150: a float32 is no finer there)
  'whose snow hangs over a slope': () => ({ near: [2e-5, 2e-5], spread: [1.7, 1.7] }),
}
for (const [name, limits] of Object.entries(PIECES))
  test(`the numbers of the code, in GLSL and in nodes: ${name}`, async ({ page }) => ask(page, name, {}, limits()))

const [TRAIL, DUG, CROWN, YARD] = [
  { map: 0, thin: 0.9 },
  { map: 1, clear: true },
  { map: 2, thin: 0.5, dry: true },
  { map: 3, clear: true, dry: true },
]
/** `layers`: how much each varies; `dry`, `thin`: how much of the ground is kept dry and how much the trail thins; `gone`: what is cleared, and its slopes. */
const GROUNDS: Record<string, Weather & { of?: number[]; dry?: number; thin?: number; gone?: number[]; drift?: number; slab?: number }> = {
  'no layers at all': {},
  'a layer the snow does not know': { layers: [{ map: 2, dry: true }], of: [0.9, 0, 0, 0], dry: 0.9 },
  'a trail that thins': { layers: [TRAIL], of: [0.9, 0, 0, 0], thin: 0.89 },
  'cleared cells, in the second place': { layers: [null, DUG], of: [0, 1, 0, 0], gone: [1, 1, 3.9, 3], drift: 2.5 },
  'two that thin and two that clear': { layers: [TRAIL, DUG, CROWN, YARD], of: [0.9, 1, 0.9, 0.9], dry: 1, thin: 0.89, gone: [1, 1, 3.9, 3.9], drift: 2.5 },
  'the same in other places, little snow': {
    layers: [YARD, CROWN, DUG, TRAIL],
    snow: 0.25,
    of: [0.9, 0.9, 1, 0.9],
    dry: 1,
    thin: 0.89,
    gone: [1, 1, 3.9, 3.9],
    drift: 2.5,
  },
  'the same, full snow': { layers: [TRAIL, DUG, CROWN, YARD], snow: 1, of: [0.9, 1, 0.9, 0.9], dry: 1, thin: 0.89, gone: [1, 1, 3.9, 3.9], drift: 2.5 },
  'full snow and no layers': { snow: 1, slab: 0 },
}
for (const [name, { of = [0, 0, 0, 0], dry = 0, thin = 0, gone = [0, 0, 0, 0], drift = 0.9, slab = 1, ...weather }] of Object.entries(GROUNDS))
  test(`the ground and its snow, in GLSL and in nodes: ${name}`, async ({ page }) => {
    const p = picture()
    await ask(page, 'the layers', weather, { near: [p, p, p, p], spread: of })
    // (the maps are read four times, and cut at a slope)
    await ask(page, 'what the layers do', weather, { near: [0, 0, p, p * 2], spread: [0, 0, dry, thin] })
    await ask(page, 'cleared off', weather, { near: [p, p, p * 4, p * 4], spread: gone })
    const lies: Limits = {
      near: [0.01 + p * 12, 0.1, 0.1, 1e-7],
      spread: [drift, slab, slab, 0],
      between: [SAME, 3e-4, 3e-4, SAME],
      hashed: true,
    }
    await ask(page, 'how the snow lies', weather, lies)
    await ask(page, 'how the snow lies', weather, lies, true)
  })

const WET: Record<string, Weather & { mask?: number }> = {
  'just wet': { wet: 0.2, reach: 0.26, mask: 0 },
  'after rain': { wet: 1, reach: 0.26 },
  'under water': { wet: 0.8, reach: 0.9 },
}
for (const [name, { mask = 1, ...weather }] of Object.entries(WET))
  test(`puddles, in GLSL and in nodes: ${name}`, async ({ page }) => {
    const limits: Limits = { near: [0.01, 0.1, 1e-7], spread: [0.95, mask, 0], hashed: true }
    for (const corner of [false, true]) await ask(page, 'puddles', weather, limits, corner)
  })

const WATER: Record<string, Weather> = { 'a clear day': {}, 'thin ice and drizzle': { ice: 0.3, rain: 0.5 }, 'a downpour': { rain: 1.4 } }
for (const [name, weather] of Object.entries(WATER))
  test(`the light under water, in GLSL and in nodes: ${name}`, async ({ page }) => {
    // (a ninth power of noise read at a place that is moved by noise)
    await ask(page, 'light under water', weather, { near: [3e-5, 3e-5, picture() * 60, 1e-7], spread: [0.16, 0.16, 1.5, 0] })
  })

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/fields.ts'), formats: ['iife'], name: 'fields' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})
const said: string[] = []
test.beforeEach(async ({ page }) => {
  page.on('pageerror', (e) => said.push(e.message))
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && said.push(m.text()))
  said.length = 0
  await page.addScriptTag({ content: code })
})

async function ask(page: Page, piece: string, weather: Weather, limits: Limits, corner = false): Promise<void> {
  const { near, spread, between = near.map(() => SAME), hashed = false } = limits
  const told = await page.evaluate(([p, w, n, c]) => numbers(p, w, n, c), [piece, weather, near, corner] as const)
  test.info().annotations.push({ type: `apart: ${piece}`, description: JSON.stringify(told) })
  expect(said).toEqual([])
  for (const [k, { glsl, nodes, strays, range, asked, ...apart }] of told.entries()) {
    const which = `${piece}, number ${k + 1}${corner ? ', at the corner' : ''}`
    expect.soft(asked, which).toBeGreaterThan(6000)
    expect.soft(range, `${which}: varies`).toBeGreaterThanOrEqual(spread[k]!)
    expect.soft(apart.between, `${which}: the nodes from the GLSL`).toBeLessThanOrEqual(between[k]!)
    expect.soft(apart.beyond, `${which}: the same far off`).toBeLessThanOrEqual(between[k]! * FAR_OFF)
    if (hashed) for (const share of strays) expect.soft(share, `${which}: off the code's`).toBeLessThanOrEqual(STRAYS)
    else expect.soft(Math.max(glsl, nodes), `${which}: from the code's`).toBeLessThanOrEqual(near[k]!)
  }
}
