/**
 * The hands-on checks the roadmap keeps open (docs/04-roadmap.md: "проверить геймпадом и на настоящем сенсорном
 * экране", "перетаскивание пальцем", "замер на Apple M1", "плейтест"), as far as a browser can stand in for the hands.
 * A controller is a `navigator.getGamepads` the test holds the buttons of; a finger is the browser's own touch input
 * (pointer events of type `touch`, as a phone sends them), not pointer events made up in the page.
 *
 * What a person still has to do is written where it belongs as `// MANUAL: why`. These stay open in the roadmap:
 * this file closes only the part that is the same on every device.
 *
 * MANUAL, the whole check (nothing here stands in for it):
 * - Roadmap, stages 30–33 and performance · "Замер на Apple M1, «Среднее»", "60 FPS на Retina", "стабильность на
 *   длительном маршруте": a frame's time on that very chip and screen. A CI runner draws in software; its numbers
 *   say nothing of an M1 (the cost in draw calls and triangles is held by tests/e2e/quality.e2e.ts).
 * - Roadmap, stages 33, 34, 35 · "Плейтест: сколько часов занимают истории / праздники", "длительность прохождения":
 *   a person's hours at a person's pace. What the content adds up to is counted in docs/audits/14-neighbor-stories.md.
 * - Roadmap, visual rows · "вид материалов при разном освещении", "движения насекомых", "капель в движении",
 *   "работа инструментами в движении", "швы персонажей на настоящей видеокарте", sound: judged by eye and ear.
 * - Roadmap · "Полный прогон перед влитием": not a test, a command (`npm run check`, `npm run e2e`) before a merge.
 */
import { expect, test, type CDPSession, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, NOISE, settled, type G } from '../e2e/walk'

type Slot = { id: string; count: number } | null
type Game = Omit<G, 'entities'> & {
  time: { claim(id: string): void }
  ui: { close(): void; openId: { value: string | null }; device: { value: 'keyboard' | 'gamepad' | 'touch' } }
  entities: {
    world: {
      with(...c: string[]): Iterable<{ transform: { x: number; z: number }; inventory?: { slots: Slot[]; equipped: number | null }; item?: { id: string } }>
    }
  }
}
declare const game: Game
type Pad = { on: boolean; axes: number[]; down: boolean[] }
declare const pad: Pad

test.setTimeout(900_000)

// standard mapping (src/engine/input/Input.ts): 0 A, 1 B, 3 Y, 6 LT, 8 Back, 9 Start, 12–15 the d-pad
const A = 0
const B = 1
const Y = 3
const LT = 6
const BACK = 8
const START = 9
const LEFT = 14
const RIGHT = 15

const frames = (page: Page, n = 4) =>
  page.evaluate(async (k) => {
    for (let i = 0; i < k; i++) await new Promise((r) => requestAnimationFrame(r))
  }, n)
const open = (page: Page) => page.evaluate(() => game.ui.openId.value)
const device = (page: Page) => page.evaluate(() => game.ui.device.value)
const where = (page: Page) =>
  page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    return { x: p.transform.x, z: p.transform.z }
  })
const pockets = (page: Page) =>
  page.evaluate(() => {
    const inv = [...game.entities.world.with('player', 'inventory')][0]!.inventory!
    return { slots: inv.slots.map((s) => s?.id ?? null), equipped: inv.equipped }
  })

/** A new island with the lesson done, and a controller that is not plugged in yet. Returns what the browser complained of. */
async function start(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  await offline(page)
  await page.addInitScript(() => {
    const state: Pad = { on: false, axes: [0, 0, 0, 0], down: Array.from({ length: 17 }, () => false) }
    ;(globalThis as unknown as { pad: Pad }).pad = state
    navigator.getGamepads = () =>
      state.on
        ? [
            {
              index: 0,
              id: 'A controller of the test',
              connected: true,
              mapping: 'standard',
              timestamp: performance.now(),
              axes: state.axes,
              buttons: state.down.map((pressed) => ({ pressed, touched: pressed, value: pressed ? 1 : 0 })),
            } as unknown as Gamepad,
          ]
        : []
    localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' }))
  })
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Руки', player: 'Тест', seed: 7, intro: false }))
  await page.evaluate(() => game.time.claim('crafting:lesson'))
  await settled(page, null)
  return errors
}

/** A button of the controller pressed and let go, each seen by the game. */
async function press(page: Page, button: number) {
  await page.evaluate((b) => void (pad.down[b] = true), button)
  await frames(page)
  await page.evaluate((b) => void (pad.down[b] = false), button)
  await frames(page)
}

test('a controller: the stick walks, the map, the phone, the pockets and the menu open and close', async ({ page }) => {
  const errors = await start(page)

  // Roadmap 30 · "Проверить настоящим Xbox-контроллером" — Action: plug the controller in and push the left stick.
  // Expected: the game takes the controller as the device in use and the player walks.
  const from = await where(page)
  await page.evaluate(() => {
    pad.on = true
    pad.axes[0] = 1
  })
  await expect.poll(async () => Math.hypot((await where(page)).x - from.x, (await where(page)).z - from.z), { timeout: 60_000 }).toBeGreaterThan(0.5)
  await page.evaluate(() => void (pad.axes[0] = 0))
  expect(await device(page)).toBe('gamepad')
  await expect(page.locator('html')).toHaveAttribute('data-device', 'gamepad')
  // MANUAL: a real Xbox controller — the browser's own mapping of its buttons, the stick's dead zone under a thumb,
  // and the pad going to sleep and waking are the hardware's; the page sees only what `getGamepads` gives.

  // Roadmap 29 · "Проверить геймпадом" (the map) — Action: Back opens the map, A goes back.
  // Expected: the big map is open, the window says which buttons choose and go back; then it is closed.
  await press(page, BACK)
  await expect.poll(() => open(page)).toBe('minimap:full')
  await expect(page.locator('.cl-padhints')).toBeVisible()
  await press(page, A)
  await expect.poll(() => open(page)).toBeNull()
  // MANUAL: "увидеть в игре цели историй и подсказки маяка поверх тумана" — whether the marks read over the fog is
  // judged by eye (that they are drawn is in tests/plugins/minimap).

  // Roadmap 9 · "проверка на телефоне и с геймпадом" (the interface) — Action: LT opens the phone, A goes back.
  // Expected: the phone is open, then closed.
  await press(page, LT)
  await expect.poll(() => open(page)).toBe('phone:phone')
  await press(page, A)
  await expect.poll(() => open(page)).toBeNull()

  // Roadmap 9 · the pockets with a controller — Action: Y opens the pockets, the d-pad moves over the cells, B takes
  // the thing under it in hand. Expected: a cell has the focus; the thing in it is the one held.
  await press(page, Y)
  await expect.poll(() => open(page)).toBe('items:pockets')
  const cell = page.locator('[data-cl-cell^="pockets:"]:focus')
  const focused = async () => ((await cell.count()) ? Number((await cell.getAttribute('data-cl-cell'))!.split(':')[1]) : -1)
  await press(page, RIGHT)
  await expect(cell).toHaveCount(1)
  const first = await focused()
  await press(page, RIGHT)
  expect(await focused(), 'the d-pad moved on to the next cell').not.toBe(first)
  // on along the cells, then back, to one with a thing in it
  for (const way of [RIGHT, LEFT]) for (let i = 0; i < 24 && !(await pockets(page)).slots[await focused()]; i++) await press(page, way)
  const index = await focused()
  expect((await pockets(page)).slots[index], 'the d-pad reached a thing').toBeTruthy()
  const before = (await pockets(page)).equipped
  await press(page, B)
  await expect.poll(async () => (await pockets(page)).equipped).toBe(before === index ? null : index)
  await press(page, A)
  await expect.poll(() => open(page)).toBeNull()

  // Roadmap 31 · "Проверить настоящим контроллером" (windows: B chooses, A goes back) — Action: Start opens the menu,
  // A goes back. Expected: the menu is open, then closed, and nothing was said in the console on the way.
  await press(page, START)
  await expect.poll(() => open(page)).toBe('engine:menu')
  await press(page, A)
  await expect.poll(() => open(page)).toBeNull()
  // MANUAL: stairs and pushed furniture with a real controller (roadmap 30, 31) — the held button and the stick are
  // played by imitation in tests/plugins/push and tests/plugins/house; how it feels in the hand is not a number.

  expect(errors).toEqual([])
})

test.describe('a finger', () => {
  test.use({ hasTouch: true })

  /** Fingers put down, moved and lifted as the browser gets them from a touch screen. */
  const fingers = async (cdp: CDPSession, type: 'touchStart' | 'touchMove' | 'touchEnd', points: Array<{ x: number; y: number }>) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) })
  const middle = async (page: Page, selector: string) => {
    const box = (await page.locator(selector).first().boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }

  test('a tap walks there, two fingers zoom, the map opens by its button', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'two fingers are sent through the Chromium debugging protocol')
    const errors = await start(page)
    const cdp = await page.context().newCDPSession(page)
    const size = page.viewportSize()!

    // Roadmap 30 · "Проверить … на настоящем сенсорном экране" — Action: tap the ground beside the player.
    // Expected: the game takes fingers as the device in use and the player walks towards the tap.
    const from = await where(page)
    await page.touchscreen.tap(size.width / 2 + 140, size.height / 2 + 40)
    await expect.poll(() => device(page)).toBe('touch')
    await expect.poll(async () => Math.hypot((await where(page)).x - from.x, (await where(page)).z - from.z), { timeout: 60_000 }).toBeGreaterThan(0.5)

    // Roadmap 30 · two fingers on the picture — Action: put two fingers down and move them apart.
    // Expected: the camera comes closer.
    const zoom = await page.evaluate(() => game.engineConfig.camera.zoom)
    const y = size.height / 2
    await fingers(cdp, 'touchStart', [
      { x: size.width / 2 - 40, y },
      { x: size.width / 2 + 40, y },
    ])
    for (let spread = 60; spread <= 200; spread += 20) {
      await fingers(cdp, 'touchMove', [
        { x: size.width / 2 - spread, y },
        { x: size.width / 2 + spread, y },
      ])
      await frames(page, 1)
    }
    await fingers(cdp, 'touchEnd', [])
    await expect.poll(() => page.evaluate(() => game.engineConfig.camera.zoom)).toBeGreaterThan(zoom)

    // Roadmap 29 · the map "на настоящем сенсорном экране" — Action: tap the small map in the corner.
    // Expected: the big map opens.
    const map = await middle(page, '.cl-minimap')
    await page.touchscreen.tap(map.x, map.y)
    await expect.poll(() => open(page)).toBe('minimap:full')
    // MANUAL: a real touch screen — the size of the buttons under a thumb, the palm on the edge of the glass, the
    // browser's own gestures (pull to refresh, the back swipe) and the notch are the phone's, not the page's.

    expect(errors).toEqual([])
  })

  test('the pockets: a thing dragged by a finger to another cell, then out of the window onto the ground', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium', 'a finger held and moved is sent through the Chromium debugging protocol')
    const errors = await start(page)
    const cdp = await page.context().newCDPSession(page)
    const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      await fingers(cdp, 'touchStart', [from])
      for (let i = 1; i <= 8; i++) {
        await fingers(cdp, 'touchMove', [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8 }])
        await frames(page, 1)
      }
      await fingers(cdp, 'touchEnd', [])
    }

    // Roadmap 10 · "Перетаскивание пальцем … не на телефоне" — Action: open the pockets and drag a thing onto an empty cell.
    // Expected: the thing lies in the cell it was dropped on, and its old cell is empty.
    await page.keyboard.press('KeyI')
    await expect.poll(() => open(page)).toBe('items:pockets')
    const had = await pockets(page)
    const full = had.slots.findIndex((s) => s !== null)
    const empty = had.slots.lastIndexOf(null)
    expect(full, 'a thing to drag').toBeGreaterThanOrEqual(0)
    expect(empty, 'an empty cell').toBeGreaterThanOrEqual(0)
    await drag(await middle(page, `[data-cl-cell="pockets:${full}"]`), await middle(page, `[data-cl-cell="pockets:${empty}"]`))
    await expect.poll(async () => (await pockets(page)).slots[empty]).toBe(had.slots[full])
    expect((await pockets(page)).slots[full]).toBeNull()

    // Roadmap 10 · the same finger — Action: drag the thing out of the window, onto the picture.
    // Expected: it is out of the pockets and lies on the ground.
    const lying = () => page.evaluate(() => [...game.entities.world.with('item', 'transform')].map((e) => e.item!.id))
    const onGround = (await lying()).filter((id) => id === had.slots[full]).length
    await drag(await middle(page, `[data-cl-cell="pockets:${empty}"]`), { x: 30, y: page.viewportSize()!.height / 2 })
    await expect.poll(async () => (await pockets(page)).slots[empty]).toBeNull()
    await expect.poll(async () => (await lying()).filter((id) => id === had.slots[full]).length).toBe(onGround + 1)
    // MANUAL: on a phone — whether the thing's picture stays visible above the finger, and whether the page scrolls
    // or zooms under a long hold, depends on the phone's browser.
    // TODO: the chest with dragging (roadmap 10, "сундук с перетаскиванием не смотрели в игре") can be walked the
    // same way once a chest is placed by `decor:pieces`; it is not written here.

    expect(errors).toEqual([])
  })
})
