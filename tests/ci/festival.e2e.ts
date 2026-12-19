/**
 * «Зимние огни» from the first day of preparation to the morning after, in the built game (GitHub
 * only, `npm run e2e:ci -- festival`): the story's steps follow the calendar, the evening sets its
 * lanterns and snow lights out, lit lanterns stay for the evening, the morning after closes the
 * festival — and nothing is written to the console as an error on the way.
 */
import { expect, test } from '@playwright/test'
import { offline } from '../e2e/offline'
import { NOISE, gameUrl, run, settled, skipLesson } from '../e2e/walk'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const game: any

const ARC = 'festivals:winter_lights'

test('Winter Lights: preparation, the evening and the morning after', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Огни', player: 'Тест', seed: 7, intro: false }))
  await settled(page, null)
  await skipLesson(page)

  const look = () =>
    page.evaluate((arc) => {
      const story = game.services.get('festivals:arcs')
      const active = story.active()
      const count = (c: string) => [...game.entities.world.with(c, 'transform')].length
      return {
        state: story.list().find((a: { id: string }) => a.id === arc)?.state,
        step: active?.step?.id ?? null,
        activities: (active?.activities ?? []).map((s: { id: string }) => s.id),
        lanterns: count('festLantern'),
        lit: [...game.entities.world.with('festLantern', 'transform')].filter((e: { festLantern: { lit: boolean } }) => e.festLantern.lit).length,
        snow: count('snowLight'),
      }
    }, ARC)
  /** The clock set to a day and an hour of December (the island's year stays). */
  const december = (day: number, hour: number) =>
    page.evaluate(
      ([d, h]) => {
        const at = new Date(game.time.nowMs())
        const to = new Date(at)
        to.setMonth(11, d!)
        to.setHours(h!, 0, 0, 0)
        game.time.shift(to.getTime() - at.getTime())
      },
      [day, hour],
    )
  /** A scene the story has started is skipped: the walk is about the steps. */
  const pastScenes = async () => {
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(3000)
      if (!(await page.$('.cl-scene-skip'))) return
      await run(page, 'scene skip')
    }
  }

  // a week before: the guest is here, the preparation is on, the evening is not
  await december(9, 12)
  await pastScenes()
  expect(await look()).toMatchObject({ state: 'live', step: 'festivals:wl_materials', activities: [], lanterns: 0, snow: 0 })
  await run(page, 'festival next')
  await run(page, 'festival next')
  await pastScenes()
  // the evening's step waits for the festival's days
  expect((await look()).step).toBe('festivals:wl_craft')
  await page.evaluate(() => game.services.get('festivals:arcs').track('craft', 1, () => true))
  expect((await look()).step).toBe('festivals:wl_craft')

  // an evening of the festival: lanterns to light and snow lights to catch are out
  await december(16, 19)
  await pastScenes()
  await expect.poll(async () => (await look()).lanterns, { timeout: 60_000 }).toBe(5)
  await expect.poll(async () => (await look()).snow, { timeout: 60_000 }).toBeGreaterThan(0)
  expect((await look()).activities).toEqual(['festivals:wl_island_lights', 'festivals:wl_snow_lights'])
  await run(page, 'festival next')
  await run(page, 'festival next')
  await pastScenes()
  expect((await look()).step).toBe('festivals:wl_letter')

  // every lantern lit and every snow light caught: the lanterns stay alight for the evening
  await page.evaluate(() => {
    const story = game.services.get('festivals:arcs')
    story.track('light', 5)
    story.track('catch', 12)
  })
  await pastScenes()
  await expect.poll(async () => (await look()).lit, { timeout: 60_000 }).toBe(5)
  await expect.poll(async () => (await look()).snow, { timeout: 60_000 }).toBe(0)
  expect((await look()).activities).toEqual([])

  // the morning after: the letter comes, the festival is over, nothing of the evening is left
  await run(page, 'day')
  await pastScenes()
  await expect.poll(async () => (await look()).state, { timeout: 60_000 }).toBe('finished')
  await expect.poll(async () => (await look()).lanterns, { timeout: 60_000 }).toBe(0)

  // and it comes back from a save as it was left
  await page.evaluate(() => game.sessions.save())
  await page.reload()
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.continue?.())
  await settled(page, null)
  expect((await look()).state).toBe('finished')

  expect(errors).toEqual([])
})
