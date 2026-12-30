/**
 * HEY-333: a loading screen opens on a place that is whole, however slowly its files come. The game's own files are
 * slowed down where it reads them (blocks of its page, handed out as blobs), so nothing depends on a slow machine.
 */
import { expect, type Page } from '@playwright/test'
import { offline } from './offline'
import { gameUrl, settled, test, WAIT, type G } from './walk'

declare const game: G & {
  title: { visible: { value: boolean } }
  events: { on(name: string, fn: (e: { id: string | null }) => void): void }
  modelLibrary: { loads: { pending: number; done: number } }
  materialTextures: { pending: number }
  renderer: { chunks: { terrainReady: boolean } }
  engineConfig: { interior: { maxWait: number } }
}
declare const slow: { ms: number; stop: boolean; seen: Array<{ what: string; pending: number; ground: boolean; empty: number }> }

/** Every file takes `ms` longer to be read; none comes at all while `stop` is on. What there was when a cover opened is written down. */
async function slowed(page: Page, ms: number): Promise<void> {
  await offline(page)
  await page.addInitScript((ms) => {
    localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' }))
    const slow = { ms, stop: false, seen: [] as object[] }
    Object.assign(globalThis, { slow })
    const read = Blob.prototype.arrayBuffer
    Blob.prototype.arrayBuffer = async function () {
      await new Promise((done) => setTimeout(done, slow.ms))
      while (slow.stop) await new Promise((done) => setTimeout(done, 100))
      return read.call(this)
    }
  }, ms)
}

/** What is still missing the moment a cover opens. */
const note = (page: Page) =>
  page.evaluate(() => {
    const look = (what: string) => {
      const near = [...game.entities.world.with('view', 'transform')] as unknown as Array<{ view: { visible: boolean; children: unknown[]; isMesh?: boolean } }>
      slow.seen.push({
        what,
        pending: game.modelLibrary.loads.pending + game.materialTextures.pending,
        ground: game.renderer.chunks.terrainReady,
        empty: near.filter((e) => e.view.visible && !e.view.isMesh && !e.view.children.length).length,
      })
    }
    game.events.on('place:opened', ({ id }) => look(id ?? 'island'))
    const splash = document.getElementById('splash')
    if (!splash) return
    new MutationObserver((_, me) => {
      if (!splash.classList.contains('done')) return
      me.disconnect()
      look('title')
    }).observe(splash, { attributes: true })
  })

const opened = (page: Page) => page.evaluate(() => slow.seen)

// (its files are slowed down on purpose, and on a slow runner so is all the rest)
test.setTimeout(900_000)

test('a slow start, a new island and the way into a room and out: each cover opens on all there is', async ({ page }) => {
  await slowed(page, 1500)
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.events, null, { timeout: WAIT })
  await note(page)
  await page.waitForFunction(() => slow.seen.length === 1, null, { timeout: WAIT })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  await settled(page, null)
  await page.evaluate(() => void game.devConsole.execute('house in'))
  await settled(page, 'house:home')
  await page.evaluate(() => void game.devConsole.execute('house out'))
  await settled(page, null)
  const whole = (what: string) => ({ what, pending: 0, ground: true, empty: 0 })
  expect(await opened(page)).toEqual([whole('title'), whole('island'), whole('house:home'), whole('island')])
})

test('a room that does not come: the veil says so, leads back, and the next time it opens', async ({ page }) => {
  await slowed(page, 0)
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions && game.title.visible.value, null, { timeout: WAIT })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  await settled(page, null)
  await note(page)
  await page.evaluate(() => {
    game.engineConfig.interior.maxWait = 3
    slow.stop = true
    void game.devConsole.execute('shop in')
  })
  const asks = page.getByRole('alertdialog')
  await expect(asks).toBeVisible({ timeout: WAIT })
  expect(await opened(page)).toEqual([])
  await asks.getByRole('button', { name: 'Вернуться' }).click()
  // (the island was whole: nothing more is asked of its files)
  await page.evaluate(() => void (slow.stop = false))
  await settled(page, null)
  await page.evaluate(() => void game.devConsole.execute('shop in'))
  await settled(page, 'shop:room')
  expect((await opened(page)).map((o) => [o.what, o.pending, o.empty])).toEqual([
    ['island', 0, 0],
    ['shop:room', 0, 0],
  ])
})
