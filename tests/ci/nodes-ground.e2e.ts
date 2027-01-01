/**
 * The snow and the wet of the ground as nodes (src/engine/render/nodes: groundSnow, groundWet, waterField): every number they
 * leave for the ground's material is the one its GLSL leaves (src/engine/render/ground), on flat land, a bank and a shore. A
 * page of its own, bundled here.
 */
import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import { Level } from '../../src/engine/render/ground/kinds'
import type { Look, Told } from './nodes/ground'

declare const compare: (look: Look) => { told: Record<string, Told>; bare: number; code: number[]; pictures: string[] }

const RAIN = { uWetness: 0.9, uWetOpen: 0.9, uWetShade: 0.9, uRain: 0.8, uPuddles: 0.6 }
/** How far apart the two may be on average, and at how many of the points by more than a hair. */
const APART = { mean: 1e-5, off: 2e-4 }
const NIGH: [number, number, number] = [5.5, 4, 3.4]

/** `shows`: what has to be there to be compared, by how far its numbers go at least; `none`: what has not to be; `text`: how long the nodes' shader is at most, of the GLSL one's text. */
const LOOKS: Record<string, Look & { shows: Record<string, number>; none?: string[]; text?: number }> = {
  'a little snow': { land: 'flat', set: { uSnow: 0.3 }, shows: { factor: 0.99, open: 0.2, dark: 0.3, clumps: 0.9 } },
  'a dusting': { land: 'flat', set: { uSnow: 0.05 }, shows: { 'lie.x': 0.5 } },
  'half snow': { land: 'flat', set: { uSnow: 0.55 }, shows: { factor: 0.99, open: 0.3, dark: 0.3, covered: 1 } },
  'whole snow': { land: 'flat', set: { uSnow: 1 }, shows: { covered: 1, 'slope.x': 0.1 } },
  'whole snow with no crust': { land: 'flat', set: { uSnow: 1, uCrustSlot: -1 }, shows: { 'slope.x': 0.1 }, none: ['covered'] },
  'snow with a smooth edge, no ripples and no sparkles': {
    land: 'flat',
    set: { uSnow: 0.5, uSnowBreak: 0, uSnowRelief: 0, uSnowGlint: 0 },
    shows: { factor: 0.99 },
    none: ['clumps'],
  },
  'cleared cells': { land: 'flat', set: { uSnow: 1 }, maps: ['cleared'], shows: { factor: 0.99, covered: 1, 'lie.y': 1 } },
  'a trail': { land: 'flat', set: { uSnow: 0.8 }, maps: ['trail'], shows: { factor: 0.2, covered: 1 } },
  'cleared cells and a trail in little snow': { land: 'flat', set: { uSnow: 0.45 }, maps: ['cleared', 'trail'], shows: { factor: 0.99 } },
  'prints seen from aside, their walls in shade': {
    land: 'flat',
    set: { uSnow: 1, uPrintsDeep: 1 },
    prints: true,
    close: NIGH,
    sun: [0.8, 0.25, 0.3],
    shows: { dark: 0.9, 'slope.x': 1, 'slope.z': 1, open: 0.3 },
  },
  'prints lit by their slope alone': { land: 'flat', set: { uSnow: 1 }, prints: true, close: NIGH, shows: { 'slope.x': 1, open: 0.2 }, none: ['dark'] },
  'prints through thin snow': {
    land: 'flat',
    set: { uSnow: 0.4, uPrintsDeep: 1 },
    prints: true,
    close: [2.6, 1.6, 4],
    sun: [0.8, 0.25, 0.3],
    shows: { factor: 0.99, dark: 0.8 },
  },
  'prints down to the ground, in a rim': {
    land: 'flat',
    set: { uSnow: 0.55, uPrintsDeep: 1, uSnowLip: [0.16, 0.05], uSnowBreak: 0 },
    prints: true,
    close: [4.2, 2.4, 3],
    shows: { factor: 0.99, dark: 0.3 },
  },
  'prints from low over the snow, by a low sun': {
    land: 'flat',
    set: { uSnow: 1, uPrintsDeep: 1 },
    prints: true,
    close: NIGH,
    low: true,
    sun: [0.8, 0.03, 0.3],
    shows: { dark: 0.9 },
  },
  // (as high as the deepest prints of the game have them: over where the line of sight begins)
  'prints with high rims round them': {
    land: 'flat',
    set: { uSnow: 1, uPrintsDeep: 1 },
    prints: true,
    rims: 0.045,
    close: NIGH,
    low: true,
    sun: [0.8, 0.25, 0.3],
    shows: { dark: 0.9, 'slope.x': 1 },
  },
  'where the map of prints ends': { land: 'flat', set: { uSnow: 1, uPrintsDeep: 1 }, prints: true, shows: { dark: 0.5, open: 0.3 } },
  'sparkles close by': { land: 'flat', set: { uSnow: 1, uSnowGlint: 6 }, close: [5, 3, 1.6], shows: { 'snow.r': 0.3 } },
  'the same spot without them': { land: 'flat', set: { uSnow: 1, uSnowGlint: 0 }, close: [5, 3, 1.6], shows: { 'snow.r': 0.02 } },
  'slush in the rain': { land: 'flat', set: { uSnow: 0.5, ...RAIN }, shows: { factor: 0.99, puddle: 0.9, puddleLeft: 0.5, dampLeft: 0.5 } },
  'snow with no sun': { land: 'flat', set: { uSnow: 0.5 }, sun: null, shows: { factor: 0.99 } },
  'a bank with its caps': { land: 'bank', set: { uSnow: 1 }, shows: { factor: 0.99, 'slope.y': 0.5, 'slope.z': 0.5, dark: 0.3, 'crust.y': 0.1 } },
  'a bank in half snow, close by': { land: 'bank', set: { uSnow: 0.6 }, close: [4, 4.6, 4], shows: { factor: 0.99, 'slope.z': 0.5 } },
  'the brink of a bank': { land: 'bank', set: { uSnow: 0.9, uPrintsDeep: 1 }, prints: true, close: [4, 4.1, 2], shows: { 'slope.z': 0.5 } },
  'a bank that leans far, its caps short': {
    land: 'bank',
    set: { uSnow: 1, uBankLean: 0.8, uSnowCap: [0, 0.6] },
    maps: ['cleared'],
    shows: { factor: 0.99 },
  },
  'a bank with cleared cells over it': { land: 'bank', set: { uSnow: 1 }, maps: ['cleared'], shows: { factor: 0.99 } },
  'prints up to a bank': { land: 'bank', set: { uSnow: 1, uPrintsDeep: 1 }, prints: true, close: [6, 4, 5], shows: { factor: 0.99, dark: 0.3 } },
  'still water, a river and the sea': { land: 'shore', shows: { shoreDamp: 0.2, 'shore.r': 0.2 } },
  'the same, another wave in a strong wind': {
    land: 'shore',
    set: { uWind: 2.4, uSwellOffset: [4.2, 5.5], uDaylight: 0.2, uRain: 0.6, uWetOpen: 0.4 },
    shows: { shoreDamp: 0.2 },
  },
  'the sea on the sand': { land: 'shore', set: { uSwellOffset: [1.1, 0.4] }, close: [8, 2.8, 4], shows: { shoreDamp: 0.4 } },
  'the rim of a pond': { land: 'shore', set: { uWetRim: [1.6, 0.9] }, close: [2, 1.6, 4.5], shows: { 'shore.r': 0.15 } },
  'a shore no map knows of': { land: 'shore', set: { uHasShore: 0 }, shows: { shoreDamp: 0.2 } },
  'where the map of the waters begins': { land: 'shore', set: { uWaterMapOrigin: [4.5, 2.5] }, shows: { shoreDamp: 0.2 } },
  'where the map of the waters ends': { land: 'shore', set: { uWaterMapOrigin: [-5.5, -5.4] }, shows: { shoreDamp: 0.2 } },
  'a shore under ice': { land: 'shore', set: { uIce: 0.6 }, shows: { shoreDamp: 0.02 } },
  'a shore in snow': { land: 'shore', set: { uSnow: 0.9, uIce: 0.5 }, shows: { factor: 0.99, 'lie.x': 0.5 } },
  'a shore in a little snow': { land: 'shore', set: { uSnow: 0.35 }, shows: { 'lie.x': 0.5 } },
  'a bed with the light of the waves on it': { land: 'shore', set: { uCaustics: 1.5 }, close: [6, 6, 4], shows: { 'shore.g': 0.3 } },
  'a bed under water that lets no red through': { land: 'shore', set: { uWaterShallow: [0.001, 0.4, 0.5] }, shows: { 'shore.g': 0.2 } },
  'a bed seen through water that is pictured': { land: 'shore', set: { uCaustics: 0, uWaterCapture: 1 }, shows: { 'shore.r': 0.1 } },
  'a shore in the rain': { land: 'shore', set: RAIN, shows: { damp: 0.5, puddle: 0.3 } },
  'rain with rings': { land: 'flat', set: RAIN, close: [5, 4, 6], shows: { puddle: 0.99, 'ripple.x': 0.3, damp: 0.3, drawn: 0.5 } },
  'after the rain': { land: 'flat', set: { ...RAIN, uRain: 0 }, shows: { puddle: 0.99, 'ripple.x': 0.01 } },
  'sand that has dried first': {
    land: 'flat',
    set: { uWetness: 0.6, uWetOpen: 0.1, uWetShade: 0.8, uPuddles: 0.7 },
    maps: ['dry'],
    shows: { damp: 0.4, puddle: 0.9 },
  },
  'shelter in the snow': {
    land: 'flat',
    set: { uSnow: 0.4, uWetShade: 0.9, uWetness: 0.2 },
    maps: ['dry'],
    sky: true,
    shows: { damp: 0.2, factor: 0.99 },
  },
  'damp only where it is sheltered': { land: 'flat', set: { uWetShade: 0.9, uSoaked: 0.3 }, maps: ['dry'], sky: true, shows: { damp: 0.5 }, none: ['puddle'] },
  'sheltered by walls alone': { land: 'flat', set: { uWetShade: 0.9, uWetness: 0.3 }, sky: true, shows: { damp: 0.2 } },
  'shelter that is not drawn': {
    land: 'flat',
    set: { uWetShade: 0.9, uWetness: 0.3, uWetOpen: 0.3, uWeatherDetail: 0 },
    maps: ['dry'],
    shows: { damp: 0.1 },
  },
  'a bank in the rain': { land: 'bank', set: RAIN, shows: { damp: 0.5, puddle: 0.9 } },
  rime: { land: 'flat', set: { uFrost: 1 }, shows: { 'frost.r': 0.2 } },
  'rime on a bank and under half snow': { land: 'bank', set: { uFrost: 0.8, uSnow: 0.5 }, shows: { 'frost.r': 0.2, factor: 0.99 } },
  'rime by the water': { land: 'shore', set: { uFrost: 0.9, uIce: 0.3 }, shows: { 'frost.r': 0.2 } },
  'the shader of a clear day': { text: 0.35, land: 'shore', level: Level.Clear, set: { uFrost: 0.4 }, shows: { shoreDamp: 0.2 }, none: ['factor', 'puddle'] },
  'the shader that knows water': { text: 0.6, land: 'bank', level: Level.Mild, set: RAIN, shows: { puddle: 0.9 }, none: ['factor'] },
  'the shader that knows snow': { text: 0.95, land: 'bank', level: Level.Snow, set: { uSnow: 0.8 }, shows: { factor: 0.99 }, none: ['puddle'] },
  'the shader of plain land': {
    land: 'flat',
    plain: true,
    set: { uSnow: 0.6, ...RAIN, uFrost: 0.4, uPrintsDeep: 1 },
    prints: true,
    maps: ['cleared', 'dry'],
    shows: { factor: 0.99, puddle: 0.9, dark: 0.3 },
  },
  'the shader of plain land on a clear day': {
    text: 0.15,
    land: 'flat',
    plain: true,
    level: Level.Clear,
    set: { uFrost: 0.7 },
    shows: { 'frost.r': 0.1 },
    none: ['factor', 'puddle'],
  },
}

let code = ''
test.beforeAll(async () => {
  const built = (await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/nodes/ground.ts'), formats: ['iife'], name: 'ground' } },
  })) as Rollup.RollupOutput[]
  code = built[0]!.output[0].code
})

for (const [name, { shows, none = [], text, ...look }] of Object.entries(LOOKS))
  test(`the ground's weather as nodes is the GLSL one: ${name}`, async ({ page }) => {
    const said: string[] = []
    page.on('pageerror', (e) => said.push(e.message))
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !m.text().includes('GPU stall') && said.push(m.text()))
    await page.addScriptTag({ content: code })
    const { told, bare, pictures, code: long } = await page.evaluate((l) => compare(l), look)
    test.info().annotations.push({ type: 'apart', description: JSON.stringify({ code: long, told }) })
    for (const [i, picture] of pictures.entries())
      await test.info().attach(['glsl', 'nodes'][i]!, { body: Buffer.from(picture.split(',')[1]!, 'base64'), contentType: 'image/png' })
    expect(said).toEqual([])
    expect.soft(bare, 'nothing of the ground shows where the snow counts as whole').toBe(0)
    if (text) expect.soft(long[1]! / long[0]!, 'what this kind of shader has no need of is left out of it').toBeLessThan(text)
    for (const [what, least] of Object.entries(shows)) expect.soft(told[what]!.range, `${what} is there to be compared`).toBeGreaterThanOrEqual(least)
    for (const what of none) expect.soft(told[what]!.range, `${what} is not there`).toBe(0)
    for (const [what, { mean, off }] of Object.entries(told)) {
      expect.soft(mean, what).toBeLessThan(APART.mean)
      expect.soft(off, what).toBeLessThan(APART.off)
    }
  })
