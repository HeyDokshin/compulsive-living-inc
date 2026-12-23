/**
 * The festivals with a story in the built game (GitHub only, `npm run e2e:ci -- festival`).
 * «Зимние огни» from the first day of preparation to the morning after: the story's steps follow
 * the calendar, the evening sets its lanterns and snow lights out, lit lanterns stay for the
 * evening, the morning after closes the festival. Then the other three of the year on one island,
 * each with its own guest, its activities out in its own hours and the things they put into the
 * world — and nothing is written to the console as an error on the way.
 */
import { expect, test, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { NOISE, WAIT, gameUrl, lived, run, settled, skipLesson } from '../e2e/walk'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const game: any

// What the game puts out in the world waits on its frames: the festival's things are set out at a check
// every game second, a frame moves the game a quarter of a second at most, and CI's software GPU takes
// seconds a frame — so these waits are the walks' minutes (`WAIT`), not one.
const ARC = 'festivals:winter_lights'

/**
 * A scene the story has started is skipped (the walk is about the steps), and one it starts after that as well.
 * The story looks at the calendar every game second: two of them are lived each time, by the game's frames —
 * three seconds by the clock were, on a slow runner, less than one frame, and the scene came up after the look.
 */
async function pastScenes(page: Page): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await lived(page, 2)
    if (!(await page.evaluate(() => game.services.get('scenes:play').current.value !== null))) return
    await run(page, 'scene skip')
  }
  expect(await page.evaluate(() => game.services.get('scenes:play').current.value), 'the scenes come to an end').toBeNull()
}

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

  // a week before: the guest is here, the preparation is on, the evening is not
  await december(9, 12)
  await pastScenes(page)
  await expect.poll(look, { timeout: WAIT }).toMatchObject({ state: 'live', step: 'festivals:wl_materials', activities: [], lanterns: 0, snow: 0 })
  await run(page, 'festival next')
  await run(page, 'festival next')
  await pastScenes(page)
  // the evening's step waits for the festival's days
  await expect.poll(async () => (await look()).step, { timeout: WAIT }).toBe('festivals:wl_craft')
  await page.evaluate(() => game.services.get('festivals:arcs').track('craft', 1, () => true))
  expect((await look()).step).toBe('festivals:wl_craft')

  // an evening of the festival: lanterns to light and snow lights to catch are out
  await december(16, 19)
  await pastScenes(page)
  await expect.poll(async () => (await look()).lanterns, { timeout: WAIT }).toBe(5)
  await expect.poll(async () => (await look()).snow, { timeout: WAIT }).toBeGreaterThan(0)
  await expect.poll(async () => (await look()).activities, { timeout: WAIT }).toEqual(['festivals:wl_island_lights', 'festivals:wl_snow_lights'])
  await run(page, 'festival next')
  await run(page, 'festival next')
  await pastScenes(page)
  await expect.poll(async () => (await look()).step, { timeout: WAIT }).toBe('festivals:wl_letter')

  // every lantern lit and every snow light caught: the lanterns stay alight for the evening
  await page.evaluate(() => {
    const story = game.services.get('festivals:arcs')
    story.track('light', 5)
    story.track('catch', 12)
  })
  await pastScenes(page)
  await expect.poll(async () => (await look()).lit, { timeout: WAIT }).toBe(5)
  await expect.poll(async () => (await look()).snow, { timeout: WAIT }).toBe(0)
  await expect.poll(async () => (await look()).activities, { timeout: WAIT }).toEqual([])

  // the morning after: the letter comes, the festival is over, nothing of the evening is left
  await run(page, 'day')
  await pastScenes(page)
  await expect.poll(async () => (await look()).state, { timeout: WAIT }).toBe('finished')
  await expect.poll(async () => (await look()).lanterns, { timeout: WAIT }).toBe(0)

  // and it comes back from a save as it was left
  await page.evaluate(() => game.sessions.save())
  await page.reload()
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.continue?.())
  await settled(page, null)
  expect((await look()).state).toBe('finished')

  expect(errors).toEqual([])
})

/** `prep` and `day`: [month from 0, day] of a day of preparation and a day of the festival. */
const YEAR = [
  {
    arc: 'festivals:spring_bloom',
    p: 'sb',
    guest: 'Мята',
    prep: [2, 26],
    day: [3, 2],
    hour: 12,
    second: 'festivals:sb_neighbours',
    activities: ['festivals:sb_tubs', 'festivals:sb_butterflies'],
    setOut: 5,
    adrift: false,
  },
  {
    arc: 'festivals:summer_fest',
    p: 'sf',
    guest: 'Плёс',
    prep: [6, 14],
    day: [6, 21],
    hour: 19,
    second: 'festivals:sf_shells',
    activities: ['festivals:sf_night_bite', 'festivals:sf_fireflies'],
    setOut: 0,
    adrift: true,
  },
  {
    arc: 'festivals:harvest',
    p: 'hf',
    guest: 'Корица',
    prep: [10, 9],
    day: [10, 16],
    hour: 12,
    second: 'festivals:hf_neighbours',
    activities: ['festivals:hf_scarecrows', 'festivals:hf_treats'],
    setOut: 5,
    adrift: false,
  },
]

test('Spring Bloom, the Summer Festival and the Harvest Fair, one after another', async ({ page }) => {
  test.setTimeout(900_000)
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Круглый год', player: 'Тест', seed: 11, intro: false }))
  await settled(page, null)
  await skipLesson(page)

  const look = (arc: string) =>
    page.evaluate((id) => {
      const story = game.services.get('festivals:arcs')
      const active = story.active()
      const things = [...game.entities.world.with('festLantern', 'transform')]
      return {
        state: story.list().find((a: { id: string }) => a.id === id)?.state,
        arc: active?.arc ?? null,
        step: active?.step?.id ?? null,
        activities: (active?.activities ?? []).map((s: { id: string }) => s.id),
        guest: game.services.get('events:now').guest()?.name ?? null,
        setOut: things.length,
        done: things.filter((e: { festLantern: { lit: boolean } }) => e.festLantern.lit).length,
        adrift: [...game.entities.world.with('snowLight', 'transform')].length,
      }
    }, arc)
  /** The clock set to a day and an hour of next year (months from 0), always ahead of now. */
  const next = new Date().getFullYear() + 1
  const date = (month: number, day: number, hour: number) =>
    page.evaluate(
      ([y, m, d, h]) => {
        const to = new Date(game.time.nowMs())
        to.setFullYear(y!, m!, d!)
        to.setHours(h!, 0, 0, 0)
        game.time.shift(to.getTime() - game.time.nowMs())
      },
      [next, month, day, hour],
    )

  for (const f of YEAR) {
    // a week before, in the afternoon (the summer guest is on the plaza from 14:00): the festival's own guest has come to prepare
    await date(f.prep[0]!, f.prep[1]!, 15)
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).guest, { timeout: WAIT }).toBe(f.guest)
    await expect
      .poll(() => look(f.arc), { timeout: WAIT, message: f.arc })
      .toMatchObject({ state: 'live', arc: f.arc, step: `festivals:${f.p}_materials`, activities: [], setOut: 0, adrift: 0 })
    await run(page, 'festival next')
    await expect.poll(async () => (await look(f.arc)).step, { timeout: WAIT }).toBe(f.second)
    await run(page, 'festival next')
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).step, { timeout: WAIT }).toBe(`festivals:${f.p}_craft`)

    // a day of the festival, in the hours of its activities: what they put into the world is out
    await date(f.day[0]!, f.day[1]!, f.hour)
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).activities, { timeout: WAIT }).toEqual(f.activities)
    await expect.poll(async () => (await look(f.arc)).setOut, { timeout: WAIT }).toBe(f.setOut)
    if (f.adrift) await expect.poll(async () => (await look(f.arc)).adrift, { timeout: WAIT }).toBeGreaterThan(0)
    await run(page, 'festival next')
    await run(page, 'festival next')
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).step, { timeout: WAIT }).toBe(`festivals:${f.p}_letter`)

    // both activities done: things set out stay, done, until the hours are over
    await page.evaluate(() => {
      const story = game.services.get('festivals:arcs')
      for (const kind of ['light', 'catch', 'collect', 'cook']) story.track(kind, 12)
    })
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).activities, { timeout: WAIT }).toEqual([])
    await expect.poll(async () => (await look(f.arc)).done, { timeout: WAIT }).toBe(f.setOut)
    await expect.poll(async () => (await look(f.arc)).adrift, { timeout: WAIT }).toBe(0)

    // the morning after: the letter, the festival is played, nothing of it is left on the island
    await run(page, 'day')
    await pastScenes(page)
    await expect.poll(async () => (await look(f.arc)).state, { timeout: WAIT }).toBe('finished')
    await expect.poll(async () => (await look(f.arc)).setOut, { timeout: WAIT }).toBe(0)
  }

  expect(errors).toEqual([])
})
