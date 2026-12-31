/**
 * The map of prints in the snow and the wet prints of shoes made of nodes draw what the GLSL ones do, and the map is read by
 * nodes as by GLSL (as nodes-sky.e2e.ts has it for the sky). No island is made: a page of its own, bundled here.
 */
import { expect, test, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Pages, Patch, Step, Walk, Wet } from './nodes/prints'

declare const map: Pages['map']
declare const reading: Pages['reading']
declare const foot: Pages['foot']
declare const wet: Pages['wet']

type Feet = Extract<Step, { feet: unknown }>['feet']
/** Somebody going from (x, z) that way, a foot after the other. */
const going = (x: number, z: number, yaw: number, steps: number, stride = 0.35): Feet =>
  Array.from({ length: steps }, (_, i) => {
    const side = i % 2 ? 1 : -1
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)]
    return [x + s * stride * i + c * 0.11 * side, z + c * stride * i - s * 0.11 * side, yaw, side]
  })
const crowd: Feet = [...going(-3, -2.5, 0.6, 14), ...going(2.6, -2, -0.9, 12), ...going(-2, 2.4, 2.2, 12), ...going(0.2, 0.1, 0.4, 9, 0.12)]
const still = { frame: {} }

const WALKS: Record<string, Walk> = {
  'a left foot and a right one, every way': {
    steps: [{ feet: Array.from({ length: 16 }, (_, i) => [(i % 4) - 1.5, (i >> 2) - 1.5, i * 0.7, i % 2 ? 1 : -1]) }, still],
  },
  'paths over each other': { steps: [{ feet: crowd }, still] },
  'a small foot, a big one': { steps: [{ feet: [[-1, 0, 1, 1, 0.12], [1, 0.4, -2, -1, 0.6]] }, still] }, // prettier-ignore
  'close up, the bars of the soles plain': { map: 1536, steps: [{ feet: crowd }, still] },
  'the bars half plain': { map: 648, steps: [{ feet: crowd }, still] },
  'from afar, no bars': { map: 512, steps: [{ feet: crowd }, { frame: { reach: 15 } }] },
  'close up, then from afar, the bars fainter': {
    map: 1536,
    steps: [{ feet: crowd.slice(0, 30) }, still, { frame: { reach: 15 } }, { feet: crowd.slice(30) }, { frame: { reach: 15 } }],
  },
  'each drawn as it is made': { steps: crowd.flatMap((one) => [{ feet: [one] }, still]) },
  'the camera goes on: drawn whole, then added to': {
    steps: [{ feet: crowd.slice(0, 30) }, still, { frame: { x: 2.3, z: -1.7 } }, { feet: crowd.slice(30) }, { frame: { x: 2.3, z: -1.7 } }],
  },
  'half filled by falling snow': { snowfall: 1, steps: [{ feet: crowd.slice(0, 25) }, still, { frame: { dt: 110 } }, { feet: crowd.slice(25) }, still] },
  'other rims, more room': { steps: [{ feet: going(0, 0, 1, 5) }, still, { rim: 0.8 }, { most: 60 }, { feet: crowd }, still] },
  'by nodes, by GLSL, by nodes again': {
    steps: [
      { feet: crowd.slice(0, 15) },
      still,
      { nodes: false },
      { feet: crowd.slice(15, 30) },
      still,
      { nodes: true },
      still,
      { feet: crowd.slice(30) },
      still,
    ],
  },
  'by nodes, then by GLSL': { steps: [{ feet: crowd.slice(0, 20) }, still, { nodes: false }, { feet: crowd.slice(20) }, still] },
}
/** What each is drawn by, one after another, where not by nodes all the way. */
const [NODES, GLSL] = ['NodeMaterial', 'ShaderMaterial']
const BY: Record<string, string[]> = { 'by nodes, by GLSL, by nodes again': [NODES, GLSL, NODES], 'by nodes, then by GLSL': [NODES, GLSL] }

/** The map lies elsewhere along x than along z, and is not of the usual size: a number taken for another one shows. */
const spread: Walk = { map: 768, steps: [{ feet: [...crowd, ...going(-8.2, 6.2, 1.2, 6)] }, { frame: { x: -1.7, z: 0.6 } }] }
/** Over prints, across the edge of the map, and all of it from afar. */
const PATCHES: Record<string, Patch> = {
  'over prints': { x: -0.6, z: -0.7, side: 1.7, points: 200 },
  'across the edge of the map': { x: -9, z: 5.6, side: 2.5, points: 160 },
  'the whole map': { x: -8, z: -5, side: 12, points: 300 },
}

const WETS: Record<string, Wet> = {
  'on flat ground': {},
  'some of them fading, some dry': { age: 14 },
  'over hills': { hills: 1, age: 9 },
  'from low down, over hills': { hills: 1, low: true },
  'a little under the ground as it is drawn': { low: true, higher: 0.055 },
  'on a bent world': { hills: 0.5, curve: 0.03, age: 9 },
  'by nodes, by GLSL, by nodes again': { hills: 1, curve: 0.02, age: 9, turns: true },
}
for (const [name, look] of Object.entries(WETS)) WETS[`${name} (into a picture of its own)`] = { ...look, into: true }

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/prints.ts'), formats: ['iife'], name: 'page' } },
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
const note = (got: object) => void test.info().annotations.push({ type: 'apart', description: JSON.stringify(got) })
async function attach(pictures: string[]): Promise<void> {
  for (const [i, picture] of pictures.entries())
    await test.info().attach(['glsl', 'nodes'][i]!, { body: Buffer.from(picture.split(',')[1]!, 'base64'), contentType: 'image/png' })
}

for (const [name, walk] of Object.entries(WALKS))
  test(`the map of prints by nodes is the GLSL one: ${name}`, async ({ page }) => {
    const said = await ready(page)
    const { pictures, ...got } = await page.evaluate((w) => map(w), walk)
    note(got)
    await attach(pictures)
    expect(said).toEqual([])
    expect(got.same).toBe(true)
    const by = BY[name] ?? [NODES]
    expect(got.by).toEqual([[GLSL], by])
    expect(got.made, 'made of nodes once for each time').toBe(by.filter((b) => b === NODES).length)
    expect(got.trodden).toBeGreaterThan(0.005)
    expect(got.heights[0], 'pressed in').toBeLessThan(-0.04)
    expect(got.heights[1], 'pushed up').toBeGreaterThan(0.008)
    expect(got.height.most).toBeLessThan(2e-4)
    expect(got.packed.most).toBeLessThan(2e-3)
    expect(got.height.mean).toBeLessThan(1e-8)
    expect(got.packed.mean).toBeLessThan(1e-7)
  })

for (const [name, patch] of Object.entries(PATCHES))
  test(`the ground reads the map by nodes as by GLSL: ${name}`, async ({ page }) => {
    const said = await ready(page)
    const got = await page.evaluate((l) => reading(l), { walk: spread, patch })
    note(got)
    expect(said).toEqual([])
    for (const [k, least] of [0.06, 0.5, 1, 1].entries()) expect(got.spread[k]).toBeGreaterThan(least)
    for (const [k, most] of [1e-6, 1e-5, 1e-3, 1e-3].entries()) expect(got.between[k]).toBeLessThan(most)
    for (const [k, most] of [2e-4, 2e-3, 2e-2, 2e-2].entries()) expect(got.hand[k]).toBeLessThan(most)
  })

test('a print lies under the foot that made it, its toe the way the foot points', async ({ page }) => {
  const said = await ready(page)
  for (const [i, one] of (
    [
      [2.3, -1.1, 0.5, 1],
      [-0.4, 3.2, 2.7, -1],
      [3.1, 2.6, -1.9, 1],
      [1.2, -2.7, -0.8, -1],
    ] as Feet
  ).entries()) {
    const all = await page.evaluate((o) => foot(o), one)
    note(all)
    for (const [by, got] of all.entries()) {
      const what = `foot ${i}, by ${by ? 'nodes' : 'GLSL'}`
      expect(got.under, what).toBeLessThan(-0.05)
      expect(got.off, `${what}: nothing is pressed in elsewhere`).toBeLessThan(0.02)
      expect(got.pushed, `${what}: snow before the toe`).toBeGreaterThan(0.004)
      expect(Math.abs(got.along), what).toBeLessThan(0.1)
      expect(got.across * one[3], `${what}: the sole leans in`).toBeGreaterThan(0.005)
      expect(got.across * one[3], what).toBeLessThan(0.05)
    }
  }
  expect(said).toEqual([])
})

for (const [name, look] of Object.entries(WETS))
  test(`wet prints by nodes are the GLSL ones: ${name}`, async ({ page }) => {
    const said = await ready(page)
    const { pictures, ...got } = await page.evaluate((l) => wet(l), look)
    note(got)
    await attach(pictures)
    expect(said).toEqual([])
    expect(got.kinds[0]).toEqual(['MeshBasicMaterial'])
    expect(got.kinds[1]).toEqual(look.turns ? ['MeshBasicNodeMaterial', 'MeshBasicMaterial'] : ['MeshBasicNodeMaterial'])
    expect(got.does.mean).toBeGreaterThan(0.1)
    expect(got.does.most).toBeGreaterThan(30)
    expect(got.mean).toBeLessThan(0.002)
    expect(got.most).toBeLessThanOrEqual(1.5)
  })
