/**
 * The night of the lighthouse as a player meets it (GitHub only, HEY-325): begun at the tower with the use key, every
 * line pressed through, the light lit by the player's answer; then the credits, left with Escape, and the island as it
 * was — with no errors on the way. What a frame of it costs goes into the report.
 */
import { expect, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { frame, gameUrl, noLesson, run, seen, settled, test, WAIT, type G } from '../e2e/walk'

type Game = Omit<G, 'services'> & {
  services: { get(id: string): never }
  ui: { openId: { value: string | null }; holds: { list(): Array<{ reason: string }> } }
}
declare const game: Game
test.setTimeout(900_000)

const NIGHT = 'lighthouse:f3_night'
const scene = (page: Page) => page.evaluate(() => (game.services.get('scenes:play') as { current: { value: string | null } }).current.value)
const opened = (page: Page) => page.evaluate(() => game.ui.openId.value)

test('the night of the lighthouse, from the tower’s door to the credits and out', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium', 'one browser is enough for the story')
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: WAIT })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 9009, intro: false }))
  await noLesson(page)
  await settled(page, null)
  for (let i = 0; i < 4; i++) await run(page, 'villagers add')
  await run(page, 'time 21:00')
  await run(page, 'lighthouse night')
  await run(page, 'lighthouse go')
  await seen(page)

  // the player stands before the door and faces it
  await page.evaluate(() => {
    const [p] = game.entities.world.with('player', 'transform') as Iterable<{ transform: { rotY: number } }>
    p!.transform.rotY = Math.PI
  })
  await seen(page)
  await expect(async () => {
    await page.keyboard.press('KeyE')
    await page.waitForFunction((id) => (game.services.get('scenes:play') as { current: { value: string | null } }).current.value === id, NIGHT, {
      timeout: 20_000,
    })
  }).toPass({ timeout: WAIT })

  const box = page.locator('.cl-scene .cl-dialogue')
  await box.waitFor({ timeout: WAIT })
  info.annotations.push({ type: 'the night, everybody', description: JSON.stringify(await frame(page, 'night')) })
  const answers: string[] = []
  await expect(async () => {
    if ((await opened(page)) === 'lighthouse:credits') return
    const answer = page.locator('.cl-scene .cl-choices button').first()
    if (await answer.isVisible()) {
      answers.push((await answer.textContent()) ?? '')
      await answer.click({ timeout: 5000 })
    } else if (await box.isVisible()) await box.click({ timeout: 5000 })
    expect(await opened(page)).toBe('lighthouse:credits')
  }).toPass({ timeout: 600_000, intervals: [700] })
  expect(answers.some((a) => a.includes('Зажечь огонь'))).toBe(true)
  expect(await scene(page)).toBeNull()

  await expect(page.locator('.cl-credits')).toContainText('Проверка')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cl-credits')).toHaveCount(0)
  expect(await page.evaluate(() => game.ui.holds.list().map((h) => h.reason))).toEqual([])
})
