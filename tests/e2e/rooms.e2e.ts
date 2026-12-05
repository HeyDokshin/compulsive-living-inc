/**
 * A walk through the game as a player takes it: a new island, into the house, curtains drawn, saved
 * inside, loaded again (straight into the room), out to the island, into the museum and back. No
 * errors on the way, and each frame stays within its budget of draw calls and triangles.
 */
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { offline } from './offline'

/**
 * What a frame may cost (all passes, 1100 × 700, default zoom, quality High, once models have loaded —
 * during the load a frame briefly costs more) — about 1.5 × what it cost when set (0.19, the same in
 * Chromium and WebKit: island 134 calls / 534 k triangles, house 71 / 74 k; 0.20 with soft-edged
 * things: island 152 / 586 k; 0.26 with the HDR picture, whose effect passes add draw calls of one
 * triangle each: island 160 / 540 k; 0.27 with boulders along the banks: island 172 / 624 k; 0.29 with
 * the meadow's grass as geometry: island 187 / 1003 k, under the phase-4 budget of 1.5 M triangles).
 * Raise on purpose, with a reason.
 */
const BUDGET = { island: { calls: 210, triangles: 1_500_000 }, room: { calls: 120, triangles: 150_000 } }

const HOUSE = 'house:home'
const MUSEUM = 'museum:hall'

// errors the browser prints about the software GPU, not about the game
const NOISE = /GL Driver|GPU stall|swiftshader|WebGL: |Automatic fallback to software|ReadPixels|TUNNEL/i

type G = {
  sessions: { session: { slot: string }; save(): Promise<unknown>; load(slot: string): Promise<void> }
  title: { create(o: { name: string; player: string; seed: number; intro?: boolean }): Promise<void> }
  ui: { close(): void }
  devConsole: { execute(line: string): Promise<void> }
  interiors: { current: string | null; area(id: string): { x: number; z: number } }
  changingPlace: boolean
  world: { onIsland: boolean; surfaceY(x: number, z: number): number }
  renderer: { chunks: { pending: number }; frameStats(): { calls: number; triangles: number }; scene: { getObjectByName(n: string): unknown } }
  entities: { world: { with(...c: string[]): Iterable<{ transform: { x: number; y: number; z: number; rotY: number } }> } }
  engineConfig: { camera: { zoom: number } }
  scheduler: { setEnabled(id: string, on: boolean): boolean }
  registries: { get(name: string): { all(): Array<Record<string, unknown>>; has(id: string): boolean } }
}
declare const game: G

const run = (page: Page, line: string) => page.evaluate((l) => game.devConsole.execute(l), line)
// the software GPU of a shared CI runner draws the HDR picture in seconds a frame: waits are in minutes
const WAIT = 150_000
test.setTimeout(900_000)

/** Wait until the veil is down and the place is meshed. */
async function settled(page: Page, place: string | null): Promise<void> {
  await page.waitForFunction((p) => game.interiors.current === p && !game.changingPlace && game.renderer.chunks.pending === 0, place, { timeout: WAIT })
  await page.waitForTimeout(800)
  await page.evaluate(() => game.ui.close())
}

/** The frame's cost once the scene has settled (models finish loading after the meshes). */
async function frame(page: Page, label: string): Promise<{ calls: number; triangles: number }> {
  await page.waitForTimeout(3000)
  // the median of a few frames in a row: the first frame after the page has waited on the test can
  // count work done in between (with the HDR picture on, about one more scene)
  const f = await page.evaluate(
    () =>
      new Promise<{ calls: number; triangles: number }>((done) => {
        const seen: Array<{ calls: number; triangles: number }> = []
        const next = () => {
          seen.push(game.renderer.frameStats())
          if (seen.length < 5) return requestAnimationFrame(next)
          const mid = (k: 'calls' | 'triangles') => seen.map((s) => s[k]).sort((a, b) => a - b)[2]!
          done({ calls: mid('calls'), triangles: mid('triangles') })
        }
        requestAnimationFrame(next)
      }),
  )
  // what is drawn, by kind — to see where a browser's extra draw calls come from
  const parts = await page.evaluate(() => {
    type O = { visible: boolean; children: O[]; type: string; name: string; castShadow?: boolean; isMesh?: boolean; isPoints?: boolean; isSprite?: boolean }
    const out: Record<string, number> = {}
    const walk = (o: O, group: string) => {
      if (!o.visible) return
      if (o.isMesh || o.isPoints || o.isSprite) {
        out[group] = (out[group] ?? 0) + 1
        if (o.castShadow) out[`${group} (shadow)`] = (out[`${group} (shadow)`] ?? 0) + 1
      }
      for (const c of o.children) walk(c, group)
    }
    for (const c of (game.renderer.scene as unknown as O).children) walk(c, c.name || c.type)
    return out
  })
  console.log(`[frame] ${label}: ${JSON.stringify(f)} ${JSON.stringify(parts)}`)
  return f
}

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
  await page.goto(pathToFileURL(resolve('dist/index.html')).href)
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  // the frame is measured with the neighbours standing at their homes (stopped as soon as the island
  // is up): where they wander would make its cost a matter of luck (each in view adds its fur)
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
  await settled(page, null)
  await run(page, 'time 11:00')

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
  await expect(page.getByText('Задёрнуть шторы')).toBeVisible({ timeout: WAIT })
  await page.keyboard.press('KeyE')
  await expect(page.getByText('Открыть шторы')).toBeVisible({ timeout: WAIT })
  await page.waitForTimeout(1500)
  await shot('curtains drawn')

  // saved in the room, loaded straight back into it
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, HOUSE)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(false)
  await expect(page.getByText('Открыть шторы')).toBeVisible({ timeout: WAIT }) // the curtains stayed drawn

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
