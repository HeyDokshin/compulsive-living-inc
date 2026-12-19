import type { Page } from '@playwright/test'

/**
 * The walks don't go out to the internet: the weather's place and forecast services (rate limited on
 * shared CI runners — a 429 shows up as a console error) answer "don't know", so the island keeps its
 * own weather, as it does offline.
 */
export const offline = (page: Page) =>
  page.route(/^https?:\/\//, (r) =>
    new URL(r.request().url()).hostname === '127.0.0.1'
      ? r.continue()
      : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: '{"success":false}' }),
  )
