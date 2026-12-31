/**
 * The relief of the new characters is as strong as the neighbours' (GitHub only, `npm run e2e:ci`: unpacking the pictures
 * takes a browser): over clothes and over fur it leans on the mean at least as far as the median of the twelve villagers,
 * in the full files and in the light ones. Weaker: node tools/models/relief.mjs <file>.
 */
import { expect, test } from '@playwright/test'
import { measure } from '../../tools/models/relief.mjs'

const VILLAGERS = ['bublik', 'gvozdik', 'iriska', 'khlyastik', 'klever', 'klyaksa', 'kolyuchka', 'kuvshinka', 'ponchik', 'pugovka', 'ryabinka', 'zefirka']
/** Those whose relief is made by the tool. */
const MADE = ['workshops/models/iya', 'workshops/models/runa', 'workshops/models/lukyan']

function median(list: readonly number[]): number {
  const sorted = list.filter((v) => !Number.isNaN(v)).sort((a, b) => a - b)
  const half = sorted.length >> 1
  return sorted.length % 2 ? sorted[half]! : (sorted[half - 1]! + sorted[half]!) / 2
}

for (const light of ['', '_light'])
  test(`the relief is as strong as the neighbours'${light}`, async ({ page }) => {
    const neighbours = []
    for (const key of VILLAGERS) neighbours.push(await measure(page, `content/villagers/models/${key}${light}.glb`))
    for (const file of MADE) {
      const own = await measure(page, `content/${file}${light}.glb`)
      for (const what of ['clothes', 'fur'] as const)
        expect.soft(own[what], `${file}${light}: ${what}`).toBeGreaterThanOrEqual(median(neighbours.map((n) => n[what])))
    }
  })
