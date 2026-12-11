/**
 * A walk through the game as a player takes it: a new island, into the house, curtains drawn, saved
 * inside, loaded again (straight into the room), out to the island, into the museum and back. No
 * errors on the way, and each frame stays within its budget of draw calls and triangles.
 */
import { expect, test } from '@playwright/test'
import { offline } from './offline'
import { frame, gameUrl, NOISE, run, settled, skipLesson, WAIT, type G } from './walk'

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
 * Raise on purpose, with a reason.
 */
const BUDGET = { island: { calls: 300, triangles: 1_500_000 }, room: { calls: 140, triangles: 150_000 } }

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

  // what content asks for exists once every plugin has added its items (rare shop goods, recipe parts)
  const missing = await page.evaluate(() => {
    const items = game.registries.get('items')
    const out: string[] = []
    for (const e of game.registries.get('events:calendar').all())
      for (const s of (e.shop ?? []) as Array<{ item: string }>) if (!items.has(s.item)) out.push(`${String(e.id)}: ${s.item}`)
    for (const r of game.registries.get('crafting:recipes').all()) {
      for (const i of r.ingredients as Array<{ item?: string }>) if (i.item && !items.has(i.item)) out.push(`${String(r.id)}: ${i.item}`)
      if (r.piece && !game.registries.get('decor:pieces').has(String(r.piece))) out.push(`${String(r.id)}: ${String(r.piece)}`)
    }
    return out
  })
  expect(missing).toEqual([])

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
    // the starting room is 8 × 8, centered in its 16 × 16 area: the window is the 3rd cell of the back wall
    Object.assign(p, { x: a.x + 4 + 2 + 0.5, z: a.z + 4 + 1 + 0.5, rotY: Math.PI })
  })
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
    await expect
      .poll(curtains, { timeout: 5000 })
      .toBe('Открыть шторы')
      .catch(() => undefined)
  }
  expect(await curtains()).toBe('Открыть шторы')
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

  // --- the look: one frame at golden hour on Low (the light chain of 0.25) and on High (HDR) -------------
  for (const q of ['low', 'high']) {
    await run(page, `quality ${q}`)
    await run(page, 'photo 17.8')
    await page.waitForFunction(() => game.renderer.chunks.pending === 0, null, { timeout: WAIT })
    await page.waitForTimeout(3000)
    await shot(`photo ${q}`)
  }
  await run(page, 'photo off')

  expect(errors).toEqual([])
})
