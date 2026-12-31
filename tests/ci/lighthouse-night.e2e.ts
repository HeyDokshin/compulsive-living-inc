/**
 * The night of the lighthouse as a player meets it (GitHub only, HEY-325): begun at the tower with the use key, as one of
 * two things to do there, every line pressed through, the light lit by the player's answer, given with the keyboard; then the credits, left with Escape, and the island as it
 * was — with no errors on the way, and no picture of it dearer than its limit.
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

/**
 * What a frame of the night may cost on Low, with four neighbours there, 1100 × 700: about 1.4 × what the heaviest one cost
 * when set (0.97, Chromium, locally, 1280 × 720: 336 calls / 1.17M triangles, the count to three seen from close by; with ten
 * neighbours 439 / 1.33M). More than a usual frame of the island (quality.e2e.ts): everybody is in the picture.
 * Raise on purpose, with a reason.
 */
const NIGHT_FRAME = { calls: 470, triangles: 1_650_000 }

type Cost = { calls: number; triangles: number }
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

  // the player steps up to the door and faces it (the command leaves them a cell away)
  await page.evaluate(() => {
    const [p] = game.entities.world.with('player', 'transform') as Iterable<{ transform: { z: number; rotY: number } }>
    p!.transform.z -= 1
    p!.transform.rotY = Math.PI
  })
  await seen(page)
  await expect(async () => {
    if ((await opened(page)) === null) await page.keyboard.press('KeyE')
    // (the atlas is still to be had there, and nobody is in the night before they have read what it is)
    const night = page.locator('.cl-which button', { hasText: 'Начать ночь маяка' })
    await night.waitFor({ timeout: 20_000 })
    expect(await page.locator('.cl-which button').count()).toBe(2)
    await night.click({ timeout: 5000 })
    await page.waitForFunction((id) => (game.services.get('scenes:play') as { current: { value: string | null } }).current.value === id, NIGHT, {
      timeout: 20_000,
    })
  }).toPass({ timeout: WAIT })

  const box = page.locator('.cl-scene .cl-dialogue')
  await box.waitFor({ timeout: WAIT })
  const everybody = await frame(page, 'night')
  info.annotations.push({ type: 'the night, everybody', description: JSON.stringify(everybody) })
  // (from here on every frame that is drawn is looked at: the close-ups come and go)
  await page.evaluate(() => {
    const worst = ((window as unknown as { worst: Cost }).worst = { calls: 0, triangles: 0 })
    const look = () => {
      const f = game.renderer.frameStats()
      worst.calls = Math.max(worst.calls, f.calls)
      worst.triangles = Math.max(worst.triangles, f.triangles)
      requestAnimationFrame(look)
    }
    look()
  })
  const answers: string[] = []
  await expect(async () => {
    if ((await opened(page)) === 'lighthouse:credits') return
    const answer = page.locator('.cl-scene .cl-choices button').first()
    if (await answer.isVisible()) {
      answers.push((await answer.textContent()) ?? '')
      await page.keyboard.press('ArrowDown')
      await page.keyboard.press('Enter')
    } else if (await box.isVisible()) await box.click({ timeout: 5000 })
    expect(await opened(page)).toBe('lighthouse:credits')
  }).toPass({ timeout: 600_000, intervals: [700] })
  expect(answers.some((a) => a.includes('Зажечь огонь'))).toBe(true)
  expect(await scene(page)).toBeNull()
  const worst = await page.evaluate(() => (window as unknown as { worst: Cost }).worst)
  info.annotations.push({ type: 'the night, the heaviest frame', description: JSON.stringify(worst) })
  for (const cost of [everybody, worst]) {
    expect(cost.calls).toBeLessThan(NIGHT_FRAME.calls)
    expect(cost.triangles).toBeLessThan(NIGHT_FRAME.triangles)
  }

  await expect(page.locator('.cl-credits')).toContainText('Проверка')
  await page.keyboard.press('Escape')
  await expect(page.locator('.cl-credits')).toHaveCount(0)
  expect(await page.evaluate(() => game.ui.holds.list().map((h) => h.reason))).toEqual([])
})
