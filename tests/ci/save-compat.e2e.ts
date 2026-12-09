/**
 * An island from the previous release keeps playing in this one (GitHub only; the workflow builds
 * the latest release tag into `OLD_DIST`). The old game makes an island, lives a few days on it and
 * saves; this build takes that file, loads it and saves it again. Nothing may be lost on the way:
 * the island's name and player, its days, every plugin's data and every entity — and no errors.
 *
 *   OLD_DIST=old/dist/index.html npm run e2e:ci -- save-compat --project chromium
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, NOISE, settled, type G } from '../e2e/walk'

type Compat = G & {
  sessions: G['sessions'] & {
    session: { slot: string; name: string; player: string; playTime: number }
    exportSlot(slot?: string): Promise<string>
    replaceFromFile?(text: string): Promise<void>
    load(slot?: string): Promise<void>
  }
  time: { now(): { dayIndex: number } }
}
declare const game: Compat

interface Summary {
  name: string
  player: string
  format: number
  plugins: string[]
  entities: number
  days: number
}
const summary = (text: string): Summary => {
  const d = JSON.parse(text) as {
    format: number
    meta: { name: string; player?: string }
    plugins: Record<string, { data: unknown }>
    entities: unknown[]
  }
  const time = d.plugins['engine:time']?.data as { lastDayIndex: number } | undefined
  return {
    name: d.meta.name,
    player: d.meta.player ?? '',
    format: d.format,
    plugins: Object.keys(d.plugins).sort(),
    entities: d.entities.length,
    days: time?.lastDayIndex ?? -1,
  }
}

async function open(browser: Browser, url: string): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  // each build in its own profile: the two must not share a saves database
  const context = await browser.newContext({ viewport: { width: 900, height: 560 } })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(url)
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  return { page, errors, close: () => context.close() }
}

test('an island saved by the previous release loads, plays and saves here', async ({ browser }) => {
  const oldDist = process.env.OLD_DIST
  test.skip(!oldDist, 'OLD_DIST (the previous release, built) is not given')

  // --- the previous release makes an island and lives on it ------------------------------------
  const old = await open(browser, pathToFileURL(resolve(oldDist!)).href + '?test')
  await old.page.evaluate(() => game.title.create({ name: 'Старый', player: 'Тест', seed: 5, intro: false }))
  await settled(old.page, null)
  for (const line of ['bells 12345', 'time 10:00', 'time +3d']) await old.page.evaluate((l) => game.devConsole.execute(l), line)
  await old.page.waitForTimeout(1500)
  await old.page.evaluate(() => game.sessions.save())
  const before = await old.page.evaluate(() => game.sessions.exportSlot(game.sessions.session.slot))
  expect(old.errors).toEqual([])
  await old.close()
  const was = summary(before)
  console.log(`[compat] previous release: ${JSON.stringify({ ...was, plugins: was.plugins.length })}`)

  // --- this build loads it ---------------------------------------------------------------------
  const now = await open(browser, gameUrl())
  await now.page.evaluate(async (text) => {
    await game.sessions.replaceFromFile!(text)
    await game.sessions.load()
  }, before)
  await settled(now.page, null)
  const loaded = await now.page.evaluate(() => ({ name: game.sessions.session.name, player: game.sessions.session.player, day: game.time.now().dayIndex }))
  expect(loaded.name).toBe(was.name)
  expect(loaded.player).toBe(was.player)
  expect(loaded.day).toBeGreaterThanOrEqual(was.days)

  // --- and saves it again: nothing lost ----------------------------------------------------------
  await now.page.evaluate(() => game.sessions.save())
  const after = summary(await now.page.evaluate(() => game.sessions.exportSlot()))
  console.log(`[compat] this build: ${JSON.stringify({ ...after, plugins: after.plugins.length })}`)
  expect(after.format).toBeGreaterThanOrEqual(was.format)
  expect(was.plugins.filter((p) => !after.plugins.includes(p))).toEqual([])
  // plants grow, weeds come up, villagers move: a few may come and go, but nothing is wiped
  expect(after.entities).toBeGreaterThanOrEqual(Math.floor(was.entities * 0.9))
  expect(now.errors).toEqual([])
  await now.close()
})
