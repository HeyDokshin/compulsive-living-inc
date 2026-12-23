/**
 * The neighbours' stories, part II, in the built game (GitHub only, `npm run e2e:ci -- stories-two`).
 * A neighbour of the second eight moves in and their three chapters are told; their recipe is asked
 * for a thing and told once it is brought; the story they share with a neighbour of the first eight
 * opens only when both their own are over, pays once and stays in the journal; the island is saved
 * and loaded with all of it — and nothing is written to the console as an error on the way.
 */
import { expect, test, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { NOISE, WAIT, gameUrl, settled, skipLesson } from '../e2e/walk'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
declare const game: any
test.setTimeout(900_000)

/** The `stories` debug command: what it says (the state of every story), or what it refuses with. */
const stories = (page: Page, ...args: string[]) =>
  page.evaluate(async (a) => {
    try {
      return String(
        await game.commands
          .all()
          .find((c: { name: string }) => c.name === 'stories')
          .run(a, {}),
      )
    } catch (e) {
      return `refused: ${e instanceof Error ? e.message : e}`
    }
  }, args)
/** Chapters told of a story (as the command lists it: `<id> <done>/<all> …`). */
const told = async (page: Page, id: string) => {
  const line = (await stories(page)).split('\n').find((l) => l.startsWith(`${id} `))
  return Number(/ (\d+)\/\d+/.exec(line ?? '')?.[1] ?? -1)
}
const short = (id: string) => id.split(':')[1]!
/** The scene on screen is skipped (its lines are read in the unit tests), and the story goes on. */
const quiet = async (page: Page) => {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const scenes = game.services.get('scenes:play')
          if (scenes.current.value === null) return true
          scenes.skip()
          return false
        }),
      { timeout: WAIT },
    )
    .toBe(true)
}
/** One chapter by the debug command: the talk, the deed and the closing scene. */
async function next(page: Page, id: string, done: number) {
  await quiet(page)
  expect(await stories(page, 'next', short(id))).not.toContain('refused')
  await expect.poll(() => told(page, id), { timeout: WAIT, message: `${id} ${done}` }).toBe(done)
  await quiet(page)
}

test('part II: an arc, a recipe for a thing, a story of two, and all of it after a reload', async ({ page }) => {
  const errors: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Двое', player: 'Тест', seed: 7, intro: false }))
  await settled(page, null)
  await skipLesson(page)

  const plan = await page.evaluate(() => {
    const all = (r: string) => game.registries.get(r).all()
    const x = all('stories:crossovers').sort((a: { order: number }, b: { order: number }) => a.order - b.order)[0]
    const arcs = all('stories:arcs') as Array<{ id: string; villager: string; keepsake: string }>
    const host = arcs.find((a) => a.villager === x.host)!
    const guest = arcs.find((a) => a.villager === x.guest)!
    const trade = all('stories:exchanges').find((e: { villager: string }) => e.villager === x.guest)
    const things = game.registries.get('items')
    const wants = trade.wants.startsWith('#') ? things.tagged(trade.wants)[0].id : trade.wants
    return {
      cross: x.id as string,
      reward: x.chapter.reward.bells as number,
      host,
      guest,
      trade: { ...trade, wants } as { recipe: string; wants: string; count: number },
    }
  })
  // both move in (the debug way: a house each)
  for (const who of [plan.host.villager, plan.guest.villager])
    expect(await page.evaluate((id) => game.services.get('villagers:bond').invite(id) || !!game.services.get('villagers:bond').get(id), who), who).toBe(true)

  // --- the guest's own story, and the keepsake of its last chapter ----------------------------------
  const owned = (id: string) =>
    page.evaluate((i) => {
      const p = [...game.entities.world.with('player', 'transform')][0]!
      return game.services.get('items:inventory').count(p, i)
    }, id)
  for (let n = 1; n <= 3; n++) await next(page, plan.guest.id, n)
  expect(await owned(plan.guest.keepsake), 'the keepsake').toBe(1)

  // --- their recipe: asked for a thing, told when it is brought, once -------------------------------
  const knows = () => page.evaluate((r) => game.services.get('crafting:book').knows(r), plan.trade.recipe)
  expect(await knows()).toBe(false)
  // (asked, not refused: a refusal would leave the recipe untold for another reason)
  expect(await stories(page, 'trade', short(plan.guest.id))).not.toContain('refused')
  await quiet(page)
  expect(await knows(), 'nothing is told for nothing').toBe(false)
  await page.evaluate((w) => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    game.services.get('items:inventory').add(p, w.wants, w.count, { quiet: true })
  }, plan.trade)
  expect(await stories(page, 'trade', short(plan.guest.id))).not.toContain('refused')
  await expect.poll(knows, { timeout: WAIT }).toBe(true)
  await quiet(page)
  expect(await owned(plan.trade.wants), 'what was asked for was given').toBe(0)
  expect(await stories(page, 'trade', short(plan.guest.id))).toContain('nothing to exchange')

  // --- the story of two: closed until the host's own story is over too -------------------------------
  expect(await stories(page, 'next', short(plan.cross))).toContain('their own stories come first')
  for (let n = 1; n <= 3; n++) await next(page, plan.host.id, n)
  const wallet = () => page.evaluate(() => game.services.get('economy:wallet').bells.value)
  const before = await wallet()
  await next(page, plan.cross, 1)
  expect(await wallet()).toBe(before + plan.reward)
  expect(await stories(page, 'next', short(plan.cross))).toContain('it is over')
  expect(await wallet(), 'paid once').toBe(before + plan.reward)

  // --- saved and loaded: the stories, the recipe and both neighbours are as they were ----------------
  const look = async () => ({
    arcs: await Promise.all([plan.guest.id, plan.host.id, plan.cross].map((id) => told(page, id))),
    ...(await page.evaluate(
      (p) => ({
        recipe: game.services.get('crafting:book').knows(p.trade.recipe) as boolean,
        here: [p.host.villager, p.guest.villager].map((id) => !!game.services.get('villagers:bond').get(id)),
      }),
      plan,
    )),
  })
  const was = await look()
  expect(was).toEqual({ arcs: [3, 3, 1], recipe: true, here: [true, true] })
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, null)
  expect(await look()).toEqual(was)
  expect(errors).toEqual([])
})
