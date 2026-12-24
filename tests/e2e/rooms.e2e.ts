/**
 * A walk through the game as a player takes it: a new island, into the house, curtains drawn, saved
 * inside, loaded again (straight into the room), out to the island, into the museum and back. No
 * errors on the way, and each frame stays within its budget of draw calls and triangles.
 */
import { expect, test } from '@playwright/test'
import { offline } from './offline'
import { frame, gameUrl, NOISE, run, seen, settled, skipLesson, type G } from './walk'

/**
 * What a frame may cost (all passes, 1100 × 700, default zoom, quality High, once models have loaded —
 * during the load a frame briefly costs more) — about 1.5 × what it cost when set (0.19, the same in
 * Chromium and WebKit: island 134 calls / 534 k triangles, house 71 / 74 k; 0.20 with soft-edged
 * things: island 152 / 586 k; 0.26 with the HDR picture, whose effect passes add draw calls of one
 * triangle each: island 160 / 540 k; 0.27 with boulders along the banks: island 172 / 624 k; 0.29 with
 * the meadow's grass as geometry: island 187 / 1003 k, under the phase-4 budget of 1.5 M triangles;
 * 0.33 with lamp light in rooms: island 189 / 1004 k, house 102 / 73 k; 0.34 with bushes and wildflowers
 * as two more kinds of meadow instances per region, bushes casting shadows, and the motes: island
 * 216 / 1196 k, measured at 1280 × 720; 0.46 with the perspective camera everywhere, the liquid glass
 * and the lighthouse: island 234 calls in Chromium, but 277 in WebKit on CI's software GL — locally
 * both browsers draw ~218, the extra is that renderer's); the house with the perspective camera and
 * its lamps: 119–121 calls on CI between runs (where the residents stand), so room 140. Low and
 * Ultra: quality.e2e.ts.
 * 0.54 (detailed trees, lawn grass, petaled flowers): High island measured ~286 calls / 1.60M–1.64M
 * triangles (Chromium/WebKit); raised triangle ceiling to 2.5M and call ceiling to 340.
 * Raise on purpose, with a reason.
 */
const BUDGET = { island: { calls: 340, triangles: 2_500_000 }, room: { calls: 140, triangles: 150_000 } }

const HOUSE = 'house:home'
const MUSEUM = 'museum:hall'

declare const game: G
test.setTimeout(900_000)

test('into the house and the museum and back, saved and loaded in a room', async ({ page, browserName }, info) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })

  await offline(page)
  // measured on High (the HDR picture): 'auto' would pick Low on a software GPU
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'high' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  // the frame is measured with the neighbours standing at their homes (stopped as soon as the island
  // is up): where they wander would make its cost a matter of luck (each in view adds its fur)
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
  await settled(page, null)
  await run(page, 'time 11:00')
  await skipLesson(page)

  const island = await frame(page, `${browserName} island`)
  info.annotations.push({ type: 'island frame', description: JSON.stringify(island) })
  expect(island.calls).toBeLessThan(BUDGET.island.calls)
  expect(island.triangles).toBeLessThan(BUDGET.island.triangles)
  await shot('island')
  await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', true))

  // --- the house ---------------------------------------------------------------------------------
  await run(page, 'house in')
  await settled(page, HOUSE)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(false)
  expect(await page.evaluate(() => !!game.renderer.scene.getObjectByName('room-shell'))).toBe(true)
  const room = await frame(page, `${browserName} house`)
  info.annotations.push({ type: 'room frame', description: JSON.stringify(room) })
  expect(room.calls).toBeLessThan(BUDGET.room.calls)
  expect(room.triangles).toBeLessThan(BUDGET.room.triangles)
  await shot('house')

  // curtains: stand in front of the left back window, facing it, and use it
  await page.evaluate(() => {
    const a = game.interiors.area('house:home')
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    // the room is centered in its 16 × 16 area. A new island's tent is 6 × 6 with one window in the middle of the
    // back wall; from 8 cells wide there are two, the left one the 3rd cell of the wall (house/room.ts, windowsOf)
    const works = (game as unknown as { services: { get(id: string): { rooms(): Array<{ w: number; d: number }> } } }).services.get('house:works')
    const hall = works.rooms()[0]!
    const x0 = (16 - hall.w) / 2
    const z0 = (16 - hall.d) / 2
    Object.assign(p, { x: a.x + x0 + (hall.w >= 8 ? 2 : Math.floor(hall.w / 2)) + 0.5, z: a.z + z0 + 1 + 0.5, rotY: Math.PI })
  })
  // the cell in front is worked out with a frame, and a frame takes seconds on a runner: pressed before it, E still
  // acts on the door the player came in by, which asks "leave or light?" — and that question then holds every press
  await seen(page)
  // no hint on screen says what E does: the curtains' own label tells whether they are drawn
  const curtains = () =>
    page.evaluate(() => {
      const def = game.registries
        .get('interactions')
        .all()
        .find((d) => d.id === 'house:curtains') as { label: (ctx: unknown) => string }
      return def.label({})
    })
  expect(await curtains()).toBe('Задёрнуть шторы')
  // E acts once the player stands and faces the window (a few frames on a slow software GPU): press
  // again only when a press long ago changed nothing, so one late press can't open them back
  for (let i = 0; i < 20 && (await curtains()) === 'Задёрнуть шторы'; i++) {
    await page.keyboard.press('KeyE')
    // a question about some other cell ("leave or light?" at the door) would hold every later press: say what it
    // asked and put it away, as a player would
    const asked = await page.evaluate(() => {
      const ui = (game as unknown as { ui: { openId: { value: string | null } } }).ui
      if (ui.openId.value !== 'player:choice') return null
      const texts = [...document.querySelectorAll('button')].map((b) => b.textContent)
      game.ui.close()
      return texts
    })
    if (asked) console.log(`[choice] ${browserName}: ${asked.join(' | ')}`)
    await expect
      .poll(curtains, { timeout: 5000 })
      .toBe('Открыть шторы')
      .catch(() => undefined)
  }
  // what stood in the way, if they did not draw: said in the failure itself (a runner's screenshots are far away)
  const stuck = await page.evaluate(() => {
    const g = game as unknown as {
      ui: { openId: { value: unknown }; modalOpen: { value: unknown }; cinema: { value: unknown }; holds: { locked: { value: unknown } } }
      services: { get(id: string): { rooms(): unknown; current?: { value: unknown } } }
    }
    const e = [...game.entities.world.with('player', 'transform')][0]! as unknown as {
      transform: { x: number; y: number; z: number; rotY: number }
      biped?: { action?: unknown }
    }
    const t = e.transform
    // which cells around the player the curtains answer to
    const def = game.registries
      .get('interactions')
      .all()
      .find((d) => d.id === 'house:curtains') as unknown as { when(ctx: object): boolean }
    const near = [-1, 0, 1].flatMap((dz) =>
      [-1, 0, 1].map((dx) => {
        try {
          return `${dx},${dz}:${def.when({ actor: e, x: Math.floor(t.x) + dx, z: Math.floor(t.z) + dz })}`
        } catch (error) {
          return `${dx},${dz}:${String(error)}`
        }
      }),
    )
    const safe = (read: () => unknown): unknown => {
      try {
        return read()
      } catch (error) {
        return String(error)
      }
    }
    return JSON.stringify({
      at: [t.x, t.y, t.z, t.rotY],
      area: safe(() => game.interiors.area('house:home')),
      place: game.interiors.current,
      rooms: safe(() => g.services.get('house:works').rooms()),
      window: safe(() => g.ui.openId.value),
      modal: safe(() => g.ui.modalOpen.value),
      cinema: safe(() => g.ui.cinema.value),
      locked: safe(() => g.ui.holds.locked.value),
      scene: safe(() => g.services.get('scenes:play').current?.value ?? null),
      action: safe(() => e.biped?.action ?? null),
      buttons: safe(() => [...document.querySelectorAll('button')].map((b) => b.textContent)),
      near,
    })
  })
  expect(await curtains(), stuck).toBe('Открыть шторы')
  await page.waitForTimeout(1500)
  await shot('curtains drawn')

  // saved in the room, loaded straight back into it
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, HOUSE)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(false)
  expect(await curtains()).toBe('Открыть шторы') // the curtains stayed drawn

  // out: back on the island, standing on its ground
  await run(page, 'house out')
  await settled(page, null)
  const out = await page.evaluate(() => {
    const t = [...game.entities.world.with('player', 'transform')][0]!.transform
    return { y: t.y, ground: game.world.surfaceY(t.x, t.z), island: game.world.onIsland }
  })
  expect(out.island).toBe(true)
  expect(Math.abs(out.y - out.ground)).toBeLessThan(1.5)
  await shot('back outside')

  // --- the museum ------------------------------------------------------------------------------------
  await run(page, 'museum all')
  await run(page, 'museum in')
  await settled(page, MUSEUM)
  expect(await page.evaluate(() => !!game.renderer.scene.getObjectByName('room-shell'))).toBe(true)
  await page.evaluate(() => (game.engineConfig.camera.zoom = 1.8))
  await page.waitForTimeout(1000)
  await shot('museum')
  await run(page, 'museum out')
  await settled(page, null)

  expect(errors).toEqual([])
})
