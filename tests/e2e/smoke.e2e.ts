/**
 * The quick walk (`npm run e2e:smoke`, Chromium only, under a minute): the built game starts for a
 * test on Low, the island comes up, the player walks somewhere with a net in hand without waving it,
 * picks the shovel by its number and digs with it, shoots a balloon down with the slingshot, and the island saves and loads back.
 * The long walks (onboarding, rooms, quality) run before a merge.
 */
import { expect, test } from '@playwright/test'
import { offline } from './offline'
import { gameUrl, NOISE, run, settled, WAIT, type G } from './walk'

type Smoke = Omit<G, 'entities'> & {
  events: { on(name: string, fn: (e: { id: string; ctx?: { actor?: { player?: unknown } } }) => void): unknown }
  services: { get(name: string): { walkTo?(x: number, z: number): boolean; walking?: boolean; held?(a: unknown): string | null } }
  entities: { world: { with(...c: string[]): Iterable<{ transform: { x: number; y: number; z: number; rotY: number }; biped?: { action?: unknown } }> } }
  time: { claim(key: string): boolean }
}
declare const game: Smoke

test('the island comes up, walks, digs, saves and loads', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'the quick walk is Chromium only; WebKit walks in the long ones')
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  await page.setViewportSize({ width: 800, height: 500 })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  // the crafting lesson (Капа's scene a few seconds into the first day) is had: on a slow machine it
  // would come up before the dig and take the key
  await page.evaluate(() => game.time.claim('crafting:lesson'))
  await settled(page, null)
  await run(page, 'time 11:00')

  // what the player does, by interaction id (ignore villagers watering flowers in the background)
  await page.evaluate(() => {
    const done: string[] = ((globalThis as unknown as { acts: string[] }).acts = [])
    game.events.on('interaction:performed', (e) => {
      if (e.ctx?.actor?.player) done.push(e.id)
    })
  })
  const acts = () => page.evaluate(() => (globalThis as unknown as { acts: string[] }).acts.slice())

  // a net in hand: a click on plain ground walks there, no empty swing on arrival
  const start = await page.evaluate(() => {
    const t = [...game.entities.world.with('player', 'transform')][0]!.transform
    return { x: Math.floor(t.x), z: Math.floor(t.z) }
  })
  // the starting kit in the dock: shovel, axe, net, rod, watering can, big shovel, slingshot — 3 is the net
  const held = () => page.evaluate(() => game.services.get('items:inventory').held!([...game.entities.world.with('player', 'transform')][0]))
  await page.keyboard.press('Digit3')
  expect(await held()).toBe('core:net')
  const walking = await page.evaluate(({ x, z }) => game.services.get('player:control').walkTo!(x + 2, z), start)
  expect(walking).toBe(true)
  await page.waitForFunction(() => !game.services.get('player:control').walking, null, { timeout: WAIT })
  expect(await page.evaluate(() => !![...game.entities.world.with('player', 'transform')][0]!.biped?.action)).toBe(false)
  expect(await acts()).toEqual([])

  // the shovel: the key digs the cell in front (or says why not)
  await page.keyboard.press('Digit1')
  expect(await held()).toBe('core:shovel')
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => (globalThis as unknown as { acts: string[] }).acts.length > 0, null, { timeout: WAIT })
  // (in winter the snow on it goes first)
  expect((await acts())[0]).toMatch(/^(tools:|landscaping:(hole|shovel_refuse)$|snow:clear$)/)

  // the slingshot: a balloon flying by, the key sends a pebble after it and the present is in the pockets
  await page.keyboard.press('Digit7')
  expect(await held()).toBe('balloons:slingshot')
  await run(page, 'balloon spawn')
  await page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    for (const b of game.entities.world.with('balloon', 'transform')) Object.assign(b.transform, { x: p.x + 3, z: p.z + 2 })
    ;(globalThis as unknown as { popped: boolean }).popped = false
    game.events.on('balloons:claimed', () => ((globalThis as unknown as { popped: boolean }).popped = true))
  })
  await page.keyboard.press('KeyE')
  await page.waitForFunction(() => (globalThis as unknown as { popped: boolean }).popped, null, { timeout: WAIT })
  expect(await acts()).toContain('balloons:shoot')

  // saved and loaded: back on the island
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, null)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(true)

  expect(errors).toEqual([])
})
