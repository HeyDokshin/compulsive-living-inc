/**
 * The first day as a new player takes it: the atelier in its studio, out onto Ося's boat (skipped
 * to the pier), Капа's welcome, the marker to the shop, Тоша handing the starting kit over, and Капа
 * waiting outside to walk the player home.
 * The pockets are empty until then and full after; no errors on the way; a reload in the middle
 * picks up where it was.
 */
import { expect, test, type Page } from '@playwright/test'
import { offline } from './offline'
import { gameUrl } from './walk'

// errors the browser prints about the software GPU, not about the game
const NOISE = /GL Driver|GPU stall|swiftshader|WebGL: |Automatic fallback to software|ReadPixels|TUNNEL/i

type G = {
  title: { visible: { value: boolean }; create(o: { name: string; player: string; seed: number; intro?: boolean }): Promise<void> }
  sessions: { session: { slot: string }; save(): Promise<unknown>; load(slot: string): Promise<void> }
  devConsole: { execute(line: string): Promise<void> }
  interiors: { current: string | null; area(id: string): { x: number; z: number; w: number; d: number } }
  changingPlace: boolean
  services: { get(name: string): { current?: { value: string | null }; walkTo?(x: number, z: number): boolean; gap?: number | null } }
  entities: { world: { with(...c: string[]): Iterable<{ inventory?: { slots: Array<{ id: string } | null> }; introActor?: { role: string } }> } }
}
declare const game: G

const run = (page: Page, line: string) => page.evaluate((l) => game.devConsole.execute(l), line)
const pockets = (page: Page) =>
  page.evaluate(() => {
    for (const e of game.entities.world.with('player', 'inventory')) return e.inventory!.slots.filter((s) => s !== null).map((s) => s!.id)
    return []
  })
// the software GPU of a shared CI runner draws a frame in seconds: everything here waits in minutes
const WAIT = 150_000
const at = (page: Page, place: string | null) => page.waitForFunction((p) => game.interiors.current === p && !game.changingPlace, place, { timeout: WAIT })
const playing = (page: Page, id: string | null) => page.waitForFunction((i) => game.services.get('scenes:play').current!.value === i, id, { timeout: WAIT })

/**
 * A conversation's two stand at the talking distance (`cutscene.talkDistance`, 1.35 blocks): the
 * player has stepped up to whom they talk to, or back from right on top of them. Where the ground
 * doesn't let them (a counter between, a ledge) a little more is fine, never closer.
 */
const talking = async (page: Page, who: string) => {
  const gap = () => page.evaluate(() => game.services.get('cutscene:talk').gap ?? null)
  await page
    .waitForFunction(
      () => {
        const g = game.services.get('cutscene:talk').gap
        return g !== null && g !== undefined && g >= 1.2 && g <= 2.4
      },
      null,
      { timeout: WAIT },
    )
    .catch(async () => {
      throw new Error(`${who}: the two stand ${await gap()} blocks apart`)
    })
}

// this walk measures no frames (rooms.e2e.ts does): a small window draws several times faster
test.use({ viewport: { width: 720, height: 450 } })
test.setTimeout(600_000)

test('the first day: atelier, boat, welcome, the kit from the shop', async ({ page }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })

  await offline(page)
  await page.goto(gameUrl(false)) // the day's summary after the kit is part of the first day
  // the title is up: an island asked for before that would end up behind it
  await page.waitForFunction(() => typeof game !== 'undefined' && !document.querySelector('#splash') && !!game.title?.visible?.value, null, {
    timeout: 120_000,
  })
  await page.evaluate(() => game.title.create({ name: 'Первый день', player: 'Тест', seed: 4242 }))

  // the atelier, in its studio; the kit is not in the pockets
  await at(page, 'wardrobe:studio')
  await expect(page.getByRole('button', { name: 'Это я!' })).toBeVisible({ timeout: WAIT })
  expect(await pockets(page)).toEqual([])
  await shot('atelier')
  await page.getByRole('button', { name: 'Это я!' }).dispatchEvent('click')

  // on the boat: skip the ride, Капа's welcome starts at the pier. Real clicks (not dispatched events):
  // nothing on screen may catch them first — the HUD, faded out for the scene, once did
  await at(page, null)
  await page
    .locator('.cl-intro-skip')
    .click({ timeout: WAIT })
    .catch(async (e: Error) => {
      const state = await page
        .evaluate(() => {
          const s = game.services as unknown as { get(name: string): { value: unknown } & (() => unknown) }
          return {
            stage: s.get('onboarding:stage').value,
            pier: s.get('onboarding:pier')(),
            place: game.interiors.current,
            scene: game.services.get('scenes:play').current!.value,
            actors: [...game.entities.world.with('introActor')].map((a) => a.introActor!.role),
          }
        })
        .catch(String)
      throw new Error(`no boat ride: ${JSON.stringify(state)}; page errors: ${errors.join(' | ') || 'none'}\n${e.message}`)
    })
  await playing(page, 'onboarding:welcome')
  await page.waitForSelector('.cl-scene', { timeout: WAIT })
  await shot('welcome')

  // saved and loaded in the middle: the boat comes in again
  const slot = await page.evaluate(() => game.sessions.session.slot)
  await page.evaluate(() => game.sessions.save())
  await page.evaluate((s) => game.sessions.load(s), slot)
  await at(page, null)
  await page.locator('.cl-intro-skip').dispatchEvent('click')
  await playing(page, 'onboarding:welcome')
  await page.waitForSelector('.cl-scene', { timeout: WAIT })
  // the two stand at talking distance: the player steps up to Капа (or back), never into her
  await talking(page, 'welcome')
  // …and then stands: once two systems pulled at them, and they ran on the spot all through it. Timed in the game's
  // own seconds, of which a frame is at most 0.25 (`GameLoop`): on a CI runner, where one takes seconds, they are
  // still stepping up long after three seconds by the clock
  const legs = await page.evaluate(async () => {
    const p = [...game.entities.world.with('player', 'transform')][0] as unknown as { transform: { x: number; z: number }; biped: { speed: number } }
    const frame = () => new Promise<number>((r) => requestAnimationFrame(r))
    const play = async (seconds: number, each?: () => void) => {
      for (let last = await frame(), lived = 0; lived < seconds;) {
        const now = await frame()
        lived += Math.min(0.25, (now - last) / 1000)
        last = now
        each?.()
      }
    }
    await play(3)
    const was = { ...p.transform }
    let most = 0
    await play(2, () => (most = Math.max(most, p.biped.speed, Math.hypot(p.transform.x - was.x, p.transform.z - was.z))))
    return most
  })
  expect(legs).toBeLessThan(0.02)
  await page.locator('.cl-scene-skip').click({ timeout: WAIT })
  await playing(page, null)

  // to the shop: the hint shows the way, Тоша hands the kit over
  await expect(page.locator('.cl-intro-hint')).toBeVisible({ timeout: WAIT })
  expect(await pockets(page)).not.toContain('core:shovel')
  await run(page, 'shop in')
  await at(page, 'shop:room')
  await playing(page, 'onboarding:kit')
  await talking(page, 'kit')
  await shot('kit')
  await run(page, 'scene skip')
  await playing(page, null)
  const kit = await pockets(page)
  for (const id of ['core:shovel', 'core:axe', 'core:net', 'core:fishing_rod', 'core:watering_can', 'core:apple']) expect(kit).toContain(id)
  await expect(page.locator('.cl-intro-hint')).toHaveCount(0)

  // and out of the shop on foot, through its door (the shop's plan: a 12 × 10 room in the middle of its area)
  const walking = await page.evaluate(() => {
    const a = game.interiors.area('shop:room')
    return game.services.get('player:control').walkTo!(a.x + Math.floor((a.w - 12) / 2) + 6, a.z + Math.floor((a.d - 10) / 2) + 9)
  })
  expect(walking).toBe(true)
  await at(page, null)

  // outside Капа comes up to walk the player home; skipped, the island is theirs, and Ося has sailed off
  await playing(page, 'onboarding:home')
  await run(page, 'scene skip')
  await page.waitForFunction(() => (game.services.get('onboarding:stage') as { value?: string }).value === 'done', null, { timeout: WAIT })
  await page.waitForFunction(() => [...game.entities.world.with('introActor')].length === 0, null, { timeout: WAIT })

  expect(errors).toEqual([])
})
