/**
 * A year on one island (GitHub only, `npm run e2e:ci -- year`): the date moves a day at a time
 * through all four seasons; every week it goes back a few days and forward again, every month the
 * island is saved and loaded. Along the way:
 * - going back and forward again over days already lived pays nothing twice (the morning post,
 *   checked with a letter every morning, keeps its count; the island's one-time claims don't repeat);
 * - the save stays a sensible size and no plugin throws.
 * The picture isn't drawn (the other walks look at it): a software GPU would take nearly all of the time.
 */
import { expect, test } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, NOISE, settled, type G } from '../e2e/walk'

type Year = G & {
  sessions: G['sessions'] & { exportSlot(): Promise<string>; load(): Promise<void> }
  time: { now(): { dayIndex: number; season: string }; shift(ms: number): void; save(): { claims: string[] } }
  config: { set(ns: string, path: string, value: unknown): void }
  services: { get(name: string): { letters?: { value: readonly unknown[] } } }
}
declare const game: Year

const DAY = 86_400_000
const DAYS = 365

test('a year of days, back and forth, saves and loads', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the year is lived in Chromium (the same code runs in every browser)')
  test.setTimeout(1_800_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  // a request the page itself dropped (a reload mid-request) is not a failure
  page.on('requestfailed', (r) => {
    if (!r.failure()?.errorText.includes('ERR_ABORTED')) errors.push(`failed: ${r.url().slice(0, 160)} (${r.failure()?.errorText})`)
  })
  await page.setViewportSize({ width: 640, height: 400 })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Год', player: 'Тест', seed: 21, intro: false }))
  await settled(page, null)
  // the island has come up and been drawn: from here only its days matter (every system still runs each frame)
  const still = await page.evaluate(() => {
    const gl = Object.values(game.renderer as object).find((v) => (v as { isWebGLRenderer?: boolean } | null)?.isWebGLRenderer) as
      { render(): void } | undefined
    if (gl) gl.render = () => {}
    return !!gl
  })
  expect(still, 'the WebGL renderer is found').toBe(true)
  // a letter from a neighbour every morning: the post shows at once if a morning pays twice.
  // Neighbours write to friends they've met (two hearts and more): everyone is one from the start.
  await page.evaluate(async () => {
    game.config.set('villagers', 'letterChance', 1)
    const save = JSON.parse(await game.sessions.exportSlot()) as { plugins: Record<string, { data: { residents?: Record<string, unknown> } }> }
    for (const id of Object.keys(save.plugins.villagers?.data.residents ?? {})) await game.devConsole.execute(`villagers friend ${id} 60`)
    await game.devConsole.execute('villagers post')
  })

  const state = () =>
    page.evaluate(() => ({
      day: game.time.now().dayIndex,
      season: game.time.now().season,
      letters: game.services.get('mail:box').letters?.value.length ?? 0,
      claims: game.time.save().claims.length,
    }))
  const step = (days: number) =>
    page.evaluate(async (ms) => {
      game.time.shift(ms)
      await new Promise((r) => requestAnimationFrame(() => r(null)))
    }, days * DAY)

  // the island's clock is the real one: a run started minutes before midnight would count a day of its own
  await page.evaluate(() => game.devConsole.execute('time 12:00'))
  const start = await state()
  const seasons = new Set([start.season])
  const firstSave = (await page.evaluate(() => game.sessions.exportSlot())).length
  for (let d = 1; d <= DAYS; d++) {
    await step(1)
    if (d % 7 === 0) {
      // back three days and forward again: those mornings were lived already
      const was = await state()
      await step(-3)
      await step(3)
      const again = await state()
      expect(again.day, `day ${d}`).toBe(was.day)
      expect(again.letters, `no second post on day ${d}`).toBe(was.letters)
      expect(again.claims, `no new claims for days already lived (day ${d})`).toBe(was.claims)
    }
    if (d % 30 === 0) {
      await page.evaluate(() => game.sessions.save())
      await page.evaluate(() => game.sessions.load())
      await settled(page, null)
      await page.evaluate(() => game.config.set('villagers', 'letterChance', 1))
    }
    seasons.add((await state()).season)
  }

  const end = await state()
  expect(end.day).toBe(start.day + DAYS)
  expect([...seasons].sort()).toEqual(['autumn', 'spring', 'summer', 'winter'])
  // a handful of one-time payouts a day at most
  expect(end.claims).toBeLessThan(DAYS * 6)
  // the post really came (otherwise "no second post" above proved nothing)
  expect(end.letters).toBeGreaterThan(start.letters + 30)
  await page.evaluate(() => game.sessions.save())
  const lastSave = (await page.evaluate(() => game.sessions.exportSlot())).length
  console.log(`[year] save ${Math.round(firstSave / 1024)} KB → ${Math.round(lastSave / 1024)} KB, claims ${end.claims}, letters ${end.letters}`)
  expect(lastSave).toBeLessThan(firstSave * 3 + 2_000_000)
  expect(errors).toEqual([])
})
