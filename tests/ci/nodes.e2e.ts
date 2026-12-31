/**
 * Node materials (src/engine/render/nodes) draw what the GLSL ones do: the same scene, drawn by the game's own modules
 * with the one and with the other, point by point. No island is made: a page of its own, bundled here.
 */
import { expect, test } from '@playwright/test'
import { resolve } from 'node:path'
import { build, type Rollup } from 'vite'
import type { Look } from './nodes/page'

declare const compare: (look: Look) => Promise<{ mean: number; far: number; colours: number; pictures: string[] }>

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
  'a lamp with shadows, soft ones put off': { lamp: true },
  'a lamp whose shadows are taken far along the normal': { soft: true, lamp: true, push: 0.3 },
  'made ready for a room as well before it is seen': { soft: true, rooms: true },
  'standard, made ready for a room as well': { kind: 'standard', soft: true, rooms: true },
  'unlit, and made ready for a room as well': { kind: 'basic', rooms: true },
  'a shadow map of another size': { soft: true, later: 'size' },
  'soft shadows put off and on again': { soft: true, later: 'softness' },
  'things drawn by facets': { soft: true, flat: 'shading' },
  'things without normals': { soft: true, flat: 'normals' },
  'a lamp lit after the first pictures': { soft: true, later: 'lamp' },
  'plain grey at dawn': { grey: true, soft: true, hour: 'dawn' },
  'plain grey at noon': { grey: true, soft: true, hour: 'noon' },
  'plain grey at night by the lamps': { grey: true, soft: true, hour: 'night' },
  'plain grey in a room': { grey: true, soft: true, hour: 'room' },
  'plain grey in a room, soft shadows put off': { grey: true, hour: 'room' },
  'the bounced light of a finished bake': { grey: true, hour: 'night', bake: 0, unshaded: true },
  'the bounced light of the next bake, finished': { grey: true, hour: 'night', bake: 1, unshaded: true },
  'grey standard at dawn': { kind: 'standard', grey: true, soft: true, hour: 'dawn' },
  'grey standard at noon': { kind: 'standard', grey: true, soft: true, hour: 'noon' },
  'grey standard at night by the lamps': { kind: 'standard', grey: true, soft: true, hour: 'night' },
  'grey standard in a room': { kind: 'standard', grey: true, soft: true, hour: 'room' },
  'all the lamps for every pixel': { grey: true, hour: 'night', lampsBy: 'all' },
  'the few lamps that matter most': { kind: 'standard', hour: 'night', lampsBy: 'top' },
  'lamps worked out at the corners': { hour: 'night', style: { lamps: 'vertex' } },
  'lamps at the corners of standard materials': { kind: 'standard', hour: 'night', lampsBy: 'top', style: { lamps: 'vertex' } },
  'no light from the lamps of the island': { hour: 'night', style: { lamps: false } },
  'petals and leaves with the sun behind them': { hour: 'dawn', style: { thin: true } },
  'petals and leaves (no shadows on them)': { hour: 'dawn', style: { thin: true }, unshaded: true },
  'the soft clouds of a plain sky': { kind: 'standard', hour: 'noon', softClouds: true, unshaded: true },
  'soft shadows with their loops kept': { soft: true, style: { shadeLoops: true } },
  'the sky mirrored': { kind: 'standard', soft: true, hour: 'noon', mirror: true },
  'glaze out of doors': { kind: 'glazed', soft: true, hour: 'noon' },
  'glaze that mirrors its room': { kind: 'glazed', soft: true, hour: 'room' },
  'glaze with a light of its own under it': { kind: 'glazed', glows: true, hour: 'night', unshaded: true },
  'standard materials with a light of their own': { kind: 'standard', glows: true, hour: 'night', unshaded: true },
  'things with bones and one without, of one material': { bones: true, soft: true },
  'things with bones, standard, on a bent world': { kind: 'standard', bones: true, curve: 0.01, unshaded: true },
  'glaze in a room pictured anew': { kind: 'glazed', soft: true, hour: 'room', later: 'room' },
  'trees in summer': { soft: true, trees: {} },
  'trees close up, with their single leaves': { soft: true, trees: { near: true } },
  'thinned trees in autumn': { soft: true, trees: { season: 'autumn', near: true } },
  'trees on their way to another copy': { trees: { holes: 'fade' } },
  'trees opened round someone behind them': { soft: true, curve: 0.01, trees: { holes: 'window', near: true } },
  'trees in the light of the island': { soft: true, trees: { evening: 'top', near: true } },
  'trees in the light of lamps listed by cells': { soft: true, trees: { evening: 'clustered', near: true } },
  'snow on things': { hour: 'noon', weather: { snow: 1 } },
  'snow on things (no shadows on them)': { hour: 'noon', weather: { snow: 1 }, unshaded: true },
  'a little snow': { hour: 'noon', weather: { snow: 0.35 }, unshaded: true },
  'snow seen from near by': { close: true, hour: 'noon', weather: { snow: 0.8 }, unshaded: true },
  'a dusting, as it begins': { hour: 'noon', weather: { snow: 0.07 }, unshaded: true },
  'snow on standard materials with a relief': { kind: 'standard', relief: true, hour: 'dawn', weather: { snow: 0.8 }, unshaded: true },
  'snow over a relief': { relief: true, weather: { snow: 0.9 }, unshaded: true },
  'snow on glaze': { kind: 'glazed', hour: 'noon', relief: true, weather: { snow: 0.7, wet: 0.5 }, unshaded: true },
  'snow and wet drawn plainly': { hour: 'noon', weather: { snow: 0.6, wet: 1, detail: 0 }, unshaded: true },
  'snow and wet with a sheen, no eaves': { hour: 'noon', weather: { snow: 0.6, wet: 1, detail: 1, eaves: true }, unshaded: true },
  'snow and wet kept off under eaves': { weather: { snow: 0.6, wet: 1, eaves: true }, unshaded: true },
  'snow and wet kept off under a roof': { hour: 'noon', weather: { snow: 0.8, wet: 0.8, roof: true }, unshaded: true },
  'snow knocked off': { hour: 'noon', weather: { snow: 1, shed: true }, unshaded: true },
  'things that say how their snow lies': { hour: 'noon', weather: { snow: 0.9, marked: true }, unshaded: true },
  'snow on what is drawn by facets': { weather: { snow: 0.7 }, flat: 'shading', unshaded: true },
  'snow on sheets seen from both sides': { seen: 'both', weather: { snow: 0.7, wet: 0.4 }, unshaded: true },
  'snow on sheets seen from both sides, without normals': { seen: 'both', flat: 'normals', weather: { snow: 0.7 }, unshaded: true },
  'snow on sheets seen from their back, without normals': { seen: 'back', flat: 'normals', weather: { snow: 0.7 }, unshaded: true },
  'snow on petals drawn by facets': { style: { thin: true }, seen: 'both', flat: 'shading', weather: { snow: 0.7, wet: 0.6 }, unshaded: true },
  'snow on what is coloured by which way it looks': { byNormal: true, relief: true, hour: 'night', weather: { snow: 1 }, unshaded: true },
  'snow in a heap on the top of things': { hour: 'noon', weather: { snow: 0.8, wet: 0.5, heaped: true }, unshaded: true },
  'one thing in the snow and one like it out of the weather': { dryToo: true, weather: { snow: 0.8 }, unshaded: true },
  'snow on petals': { hour: 'noon', style: { thin: true }, weather: { snow: 0.7, wet: 0.4 }, unshaded: true },
  'snow on things with bones': { bones: true, weather: { snow: 0.8, wet: 0.5, shed: true }, unshaded: true },
  'wet things': { soft: true, hour: 'noon', weather: { wet: 1 } },
  'wet things at dawn, highlights broadened': { kind: 'standard', relief: true, hour: 'dawn', weather: { wet: 0.8, soft: true }, unshaded: true },
  'wet things by the lamps': { relief: true, hour: 'night', weather: { wet: 1, soft: true }, unshaded: true },
  'wet things by the few lamps that matter most': { hour: 'night', lampsBy: 'top', weather: { wet: 0.7 }, unshaded: true },
  'snow by the lamps': { hour: 'night', lampsBy: 'all', weather: { snow: 0.7, wet: 0.7 }, unshaded: true },
  'dry things out of doors by the lamps': { kind: 'standard', hour: 'night', weather: {}, unshaded: true },
  'things under water': { hour: 'noon', weather: { wet: 1, sunk: true }, unshaded: true },
  'plants the snow buries': { hour: 'noon', style: { hideUnderSnow: true }, weather: { snow: 0.55 }, unshaded: true },
  'plants on trails in the snow': { hour: 'noon', style: { hideUnderSnow: true }, weather: { snow: 0.8, trails: true }, unshaded: true },
  'blades rooted in a patch': { many: 300, hour: 'noon', style: { rooted: true }, weather: { wet: 0.9, trails: true }, unshaded: true },
  'blades the snow buries one by one': {
    many: 300,
    hour: 'noon',
    style: { rooted: true, hideUnderSnow: true },
    weather: { snow: 0.6, wet: 0.3, trails: true },
    unshaded: true,
  },
  'trees under snow': { soft: true, trees: {}, weather: { snow: 1 } },
  'trees close up under a little snow': { soft: true, trees: { near: true }, weather: { snow: 0.6 } },
  'thinned trees with some of their snow knocked off': { soft: true, trees: { season: 'autumn', near: true }, weather: { snow: 0.9, shed: true } },
  'trees in the rain': { soft: true, trees: { evening: 'all', near: true }, weather: { wet: 1, soft: true } },
}

for (const [name, look] of Object.entries(LOOKS)) if (look.trees) LOOKS[`${name} (no shadows on them)`] = { ...look, unshaded: true }

/**
 * How far apart the two may be (of 255) and what share of the numbers further than 8 apart. Shadows are worked out with other
 * roundings, so at their edges a pixel here and there falls on the other side; the edges of single leaves are many. All else is the same.
 */
const APART = { shaded: [0.1, 0.002], leaves: [0.11, 0.004], unshaded: [0.002, 0.0001] } as const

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
    const { mean, far, colours, pictures } = await page.evaluate((l) => compare(l), look)
    test.info().annotations.push({ type: 'apart', description: `${mean.toFixed(4)} ${far.toFixed(5)}` })
    for (const [i, picture] of pictures.entries())
      await test.info().attach(['glsl', 'nodes'][i]!, { body: Buffer.from(picture.split(',')[1]!, 'base64'), contentType: 'image/png' })
    expect(said).toEqual([])
    expect(colours).toBeGreaterThan(look.kind === 'basic' ? 2 : 100)
    const [mostMean, mostFar] = APART[look.unshaded ? 'unshaded' : look.trees?.near ? 'leaves' : 'shaded']
    expect(mean).toBeLessThan(mostMean)
    expect(far).toBeLessThan(mostFar)
  })
