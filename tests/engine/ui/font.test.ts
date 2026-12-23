/** The game's own typeface: Nunito travels inside the build, so the interface looks the same on every device. */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { expect, it } from 'vitest'
import { UI_CSS } from '../../../src/engine/ui/theme'

const css = readFileSync('src/style.css', 'utf8')

it('the font file is in the project, as WOFF2, with its licence beside it', () => {
  const src = /@font-face\s*{[^}]*font-family:\s*'Nunito'[^}]*src:\s*url\('([^']+)'\)\s*format\('woff2'\)/.exec(css)
  expect(src, 'an @font-face for Nunito in src/style.css').not.toBeNull()
  const file = `src/${src![1]!.replace(/^\.\//, '')}`
  expect(existsSync(file), file).toBe(true)
  expect(statSync(file).size).toBeLessThan(160 * 1024)
  expect(readFileSync('src/assets/fonts/OFL.txt', 'utf8')).toContain('SIL Open Font License')
})

it('is one variable file for every weight the interface uses', () => {
  expect(css).toMatch(/font-weight:\s*200 1000/)
})

it('comes first: in the interface, on the page and on the splash screen', () => {
  expect(/--ui-font:\s*([^;]+);/.exec(UI_CSS)![1]).toMatch(/^"Nunito"/)
  const families = [...css.matchAll(/font(?:-family)?:\s*([^;]+);/g)].map((m) => m[1]!.replace(/\s+/g, ' ')).filter((f) => !f.includes('woff2'))
  expect(families.length).toBeGreaterThanOrEqual(2)
  for (const f of families) expect(f).toMatch(/(^|\dpx )'Nunito'/)
})
