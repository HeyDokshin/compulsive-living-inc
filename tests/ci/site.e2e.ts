/**
 * The game as its site serves it (GitHub only, `npm run e2e:ci`): `dist/web`, the page with its models beside it. The page
 * fetches only what it needs, then keeps the rest, so the whole game plays without a network; and a model that cannot be had
 * is said, not left out in silence.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join, normalize } from 'node:path'
import { expect, test as base, type Page } from '@playwright/test'
import { WAIT, settled, type G } from '../e2e/walk'

declare const game: G & { title: G['title'] & { visible: { value: boolean } } }

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png' }

/** The site on a port of its own: what was asked for, and what it has not got now. */
interface Site {
  url: string
  asked: string[]
  broken: RegExp | null
}
const test = base.extend<{ site: Site }>({
  site: async ({ context }, use) => {
    const site: Site = { url: '', asked: [], broken: null }
    const server: Server = createServer((req, res) => {
      const path = normalize(new URL(req.url!, 'http://site').pathname).slice(1) || 'index.html'
      site.asked.push(path)
      try {
        if (site.broken?.test(path)) throw new Error('broken')
        const body = readFileSync(join('dist/web', path))
        res.writeHead(200, { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
      } catch {
        res.writeHead(404).end('not found')
      }
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    site.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    await context.addInitScript(() => {
      navigator.getGamepads = () => []
      localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' }))
    })
    // (the weather's services: as in the other walks; what the page makes for itself, `blob:`, is its own)
    await context.route(
      (url) => url.protocol.startsWith('http') && url.hostname !== '127.0.0.1',
      (r) => r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":false}' }),
    )
    await use(site)
    server.closeAllConnections()
    await new Promise((done) => server.close(done))
  },
})

const titled = (page: Page) =>
  page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions && game.title.visible.value && !document.getElementById('splash'), null, {
    timeout: WAIT,
  })
/** A new island, and the player on it: the title has gone. */
const start = async (page: Page) => {
  await page.evaluate(() => void game.title.create({ name: 'Сайт', player: 'Тест', seed: 11, intro: false }))
  await page.waitForFunction(() => !game.title.visible.value, null, { timeout: WAIT })
  await settled(page, null)
}

test('the models come as files when they are needed, and then the game plays without a network', async ({ page, context, site, browserName }) => {
  const all = readdirSync('dist/web/models')
  await page.goto(site.url + '?test')
  await titled(page)
  const needed = new Set(site.asked.filter((p) => p.startsWith('models/')))
  expect(needed.size).toBeGreaterThan(0)
  await start(page)
  // (Playwright's WebKit has no service worker of a page it is testing)
  test.skip(browserName !== 'chromium', 'the copy is kept by a service worker')
  const kept = () => page.evaluate(async () => (await (await caches.open('compulsive-living-models')).keys()).length)
  await expect.poll(kept, { timeout: WAIT }).toBe(all.length)
  await context.setOffline(true)
  site.broken = /./
  await page.goto(site.url + '?test')
  await titled(page)
  await start(page)
  await page.evaluate(() => void game.devConsole.execute('shop in'))
  await settled(page, 'shop:room')
})

test.describe('with nobody to keep a copy', () => {
  test.use({ serviceWorkers: 'block' })

  test('a room whose models cannot be had says so, and opens when they can', async ({ page, site }) => {
    await page.goto(site.url + '?test')
    await titled(page)
    await start(page)
    site.broken = /models\//
    await page.evaluate(() => void game.devConsole.execute('museum in'))
    const again = page.getByRole('button', { name: 'Ещё раз' })
    await expect(again).toBeVisible({ timeout: WAIT })
    site.broken = null
    await again.click()
    await settled(page, 'museum:hall')
    await expect(again).toBeHidden()
  })
})
