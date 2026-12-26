import type { Page } from '@playwright/test'

/**
 * The walks don't go out to the internet: the weather's place and forecast services (rate limited on
 * shared CI runners — a 429 shows up as a console error) answer "don't know", so the island keeps its
 * own weather, as it does offline. Nor do they take a controller that happens to be connected to the machine:
 * the browser hears it from whatever its owner is playing, and the hero walks off (a walk that needs one makes
 * its own, after this).
 */
export const offline = async (page: Page) => {
  await page.addInitScript(() => (navigator.getGamepads = () => []))
  await page.route(/^https?:\/\//, (r) =>
    new URL(r.request().url()).hostname === '127.0.0.1'
      ? r.continue()
      : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":false}' }),
  )
}
