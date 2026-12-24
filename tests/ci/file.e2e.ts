/**
 * The one-file game is really one file (GitHub only, `npm run e2e:ci`): `dist/index.html`, opened
 * from disk as a player opens it (no `?test`), asks for nothing on the disk besides itself — workers,
 * textures, models and fonts are inside — and gets to the title screen and onto a new island.
 * The internet is answered "offline" (the weather), as in the other walks.
 */
import { readFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, settled, test, type G } from '../e2e/walk'

declare const game: G & { title: G['title'] & { visible: { value: boolean } } }

test('the built file needs nothing else on the disk', async ({ page, errors }) => {
  const html = readFileSync('dist/index.html', 'utf8')
  // nothing in the page points at a local file: scripts, styles and workers are inlined
  const local = [...html.matchAll(/\b(?:src|href)\s*=\s*["'](?!data:|blob:|https?:|#|mailto:)([^"']+)["']/g)].map((m) => m[1]!)
  expect(local.filter((p) => !/^(manifest\.webmanifest|icon-[\w-]+\.png|sw\.js)$/.test(p.replace(/^\.\//, '')))).toEqual([])

  const requested: string[] = []
  page.on('request', (r) => {
    const url = r.url()
    if (url.startsWith('file:')) requested.push(url)
  })
  page.on('requestfailed', (r) => {
    if (r.url().startsWith('file:')) errors.push(`failed: ${r.url()}`)
  })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  const url = gameUrl(false)
  await page.goto(url)
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions && game.title.visible.value, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Файл', player: 'Тест', seed: 11, intro: false }))
  await settled(page, null)

  // the page itself, and (where the browser allows a worker from file://) nothing else
  const others = requested.filter((r) => r.split('?')[0] !== url.split('?')[0])
  expect(others).toEqual([])
})
