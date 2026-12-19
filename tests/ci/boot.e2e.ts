/**
 * The game starts (GitHub only, `npm run e2e:ci`): within a minute the page has a `game` and its title
 * screen, with no page errors. When it doesn't, the failure says why — what the page threw or logged, and
 * whether the browser gives WebGL at all — where the longer walks only time out (HEY-166: Firefox on
 * GPU-less runners).
 */
import { expect, test } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, NOISE, type G } from '../e2e/walk'

declare const game: G & { title: G['title'] & { visible: { value: boolean } } }

test('the game starts, and says why when it does not', async ({ page }) => {
  const said: string[] = []
  page.on('pageerror', (e) => said.push(`pageerror: ${e.message}\n${e.stack ?? ''}`))
  page.on('console', (m) => {
    if ((m.type() === 'error' || m.type() === 'warning') && !NOISE.test(m.text())) said.push(`${m.type()}: ${m.text()}`)
  })
  await offline(page)
  await page.goto(gameUrl())
  const started = await page
    .waitForFunction(() => typeof game !== 'undefined' && !!game.sessions && game.title.visible.value, null, { timeout: 60_000 })
    .then(() => true)
    .catch(() => false)
  const webgl = await page.evaluate(() => {
    const c = document.createElement('canvas')
    const gl = (c.getContext('webgl2') ?? c.getContext('webgl')) as WebGLRenderingContext | null
    if (!gl) return 'none'
    const info = gl.getExtension('WEBGL_debug_renderer_info')
    return `${gl instanceof WebGLRenderingContext ? 'webgl1' : 'webgl2'} ${info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)}`
  })
  console.log(`webgl: ${webgl}`)
  expect({ started, said }, `webgl: ${webgl}`).toEqual({ started: true, said: [] })
})
