/**
 * Dyed characters on a real graphics card (GitHub only, `npm run e2e:ci`): the shader of `DyeBake` gives what `dyeSpot`
 * works out (the face, the tests and the tools go by that one), and the pictures are the same again after the card has
 * lost its memory, as an iPhone's does with the game in the background.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import JSON5 from 'json5'
import { build } from 'vite'
import { ModelDefSchema, type ModelDef } from '../../src/engine/models/defs'
import type { DyesPage } from './dyes.page'

declare const dyes: DyesPage
type Skinned = NonNullable<ModelDef['skinned']>

/** The page's script, made as the game's is. */
let script = ''
test.beforeAll(async () => {
  const out = await build({
    configFile: false,
    logLevel: 'error',
    build: { write: false, minify: false, lib: { entry: resolve('tests/ci/dyes.page.ts'), formats: ['iife'], name: 'page' } },
  })
  script = (Array.isArray(out) ? out : [out]).flatMap((o) => ('output' in o ? o.output : [])).find((c) => c.type === 'chunk')!.code
})

const warnings: string[] = []
async function open(page: Page) {
  warnings.length = 0
  page.on('console', (m) => ['warning', 'error'].includes(m.type()) && warnings.push(m.text()))
  await page.goto('about:blank')
  await page.addScriptTag({ content: script })
}

const models = (pack: string) => JSON5.parse<{ id: string }[]>(readFileSync(`content/${pack}/models.json5`, 'utf8'))
const skinned = (pack: string, id: string): Skinned => ModelDefSchema.parse(models(pack).find((m) => m.id === id)).skinned!

const DYED: Array<[pack: string, id: string, palette: Record<string, string>]> = [
  ['villagers', 'villagers:zefirka', { s: '#f2efe9', S: '#30303a', u: '#d94f6a', t: '#f2c230', o: '#26262c' }],
  ['player', 'player:boy', { s: '#8a5a3c', t: '#17171c', h: '#e8d8a0', p: '#3a7a4a', o: '#ffffff' }],
]
for (const [pack, id, palette] of DYED)
  test(`the card dyes as the formula does: ${id}`, async ({ page }) => {
    await open(page)
    const def = skinned(pack, id)
    const heights = [0.1, 0.35, 0.8, 1.05, 1.4]
    // (eyes in the picture are left alone by the card, by where they are; the formula is told of a spot, not of them)
    const seen = await page.evaluate(([def, palette, heights]) => dyes.formula({ ...def, eyes: undefined }, { palette }, heights), [
      def,
      palette,
      heights,
    ] as const)
    for (const { y, off, at, ties } of seen) {
      expect(off, `${y} up, the colour ${at}`).toBeLessThan(1.5)
      expect(ties, `${y} up: as near to two surfaces`).toBeLessThan(200)
    }
    expect(Math.max(...seen.map((s) => s.changed))).toBeGreaterThan(1000)
  })

test('a mark is drawn on both cheeks in its own colour, and nothing round it', async ({ page }) => {
  await open(page)
  const def = skinned('villagers', 'villagers:zefirka')
  // (of the first surface that is fur or skin: marks lie on no other)
  const { color } = def.surfaces!.find((s) => s.is === 'fur' || s.is === 'skin')!
  const seen = await page.evaluate(([def, color]) => dyes.marked({ ...def, surfaces: [{ ...def.surfaces![0]!, is: 'fur', color }] }, color, '#3060d0'), [
    def,
    color,
  ] as const)
  const near = (got: number[], hex: string) => Math.max(...[1, 3, 5].map((i, k) => Math.abs(parseInt(hex.slice(i, i + 2), 16) - got[k]!)))
  for (const dot of seen.dots) expect(near(dot, '#3060d0'), String(dot)).toBeLessThan(3)
  expect(near(seen.between, color), String(seen.between)).toBeLessThan(2)
  expect(seen.black).toBe(0)
})

test('a picture is the same again after the card has lost its memory', async ({ page }) => {
  await open(page)
  const def = skinned('villagers', 'villagers:zefirka')
  const seen = await page.evaluate((def) => dyes.lostAndBack(def, { palette: { s: '#d94f6a', S: '#30303a' } }), def)
  expect(seen).toEqual({ off: 0, dark: false, error: 0 })
  // (nothing of the old card is freed on the new one)
  expect(warnings.filter((w) => /delete|belong/i.test(w))).toEqual([])
})
