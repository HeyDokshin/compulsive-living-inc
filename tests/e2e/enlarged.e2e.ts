/**
 * The interface enlarged, as it is in a big window (`engine/ui/scale.ts`): what is laid out by the size of its box stays
 * in it, in Chromium and in WebKit — the Mac app and Safari, which measure such things by rules of their own. Once the
 * pockets lay over the panel beside them there, and the tool bar was twice as long as its tools.
 */
import { expect } from '@playwright/test'
import { offline } from './offline'
import { gameUrl, noLesson, settled, test, type G } from './walk'

declare const game: G & { ui: { open(id: string): void; openId: { value: string | null } } }
test.setTimeout(600_000)

test('windows and the tool bar keep to their boxes in an enlarged interface', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 760 })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low', uiScale: 1.3 })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  await noLesson(page)
  await settled(page, null)
  // The island stands still behind the windows: only their boxes are looked at. Drawn by a runner without a GPU, one frame
  // follows another with no gap, and whatever is not a frame — a timer, this walk's own questions — waits its turn for
  // longer than the walk does: a window long open was never seen.
  expect(await page.evaluate(() => game.scheduler.setEnabled('engine:render', false))).toBe(true)
  expect(await page.evaluate(() => Number(document.documentElement.style.getPropertyValue('--ui-zoom')))).toBeGreaterThan(1.2)

  /** How far the first `inner` reaches out of the nearest `outer` round it, to any side (pixels; under 0: it is inside). */
  const out = (inner: string, outer: string) =>
    page.evaluate(
      ([inner, outer]) => {
        const all = [...document.querySelectorAll(inner!)].filter((e) => !e.closest('.leaving'))
        if (!all.length) return null
        return Math.max(
          ...all.map((e) => {
            const r = e.getBoundingClientRect()
            const box = e.parentElement!.closest(outer!)!.getBoundingClientRect()
            return Math.max(box.left - r.left, r.right - box.right)
          }),
        )
      },
      [inner, outer],
    )

  // the pill of tools ends where its last tool does (and the gap round them)
  const slack = await page.evaluate(() => {
    const pill = document.querySelector('.cl-tools')!
    return pill.getBoundingClientRect().right - pill.lastElementChild!.getBoundingClientRect().right
  })
  expect(slack).toBeLessThan(20)

  for (const [id, inner, key] of [
    ['items:pockets', '.cl-bag-grid .cl-cell', null],
    ['patterns:editor', '.cl-drawing > div', null],
    ['shop:catalogue', '.cl-cells-end > :last-child', null],
    ['economy:market', '.cl-cells-end > :last-child', null],
    ['shop:catalogue', '.cl-turn :is(img, canvas)', 'KeyR'], // (looked at from all sides)
  ] as const) {
    const box = inner.startsWith('.cl-turn') ? '.cl-sheet' : inner.startsWith('.cl-cells-end') ? '.cl-cells-end' : '.cl-frame'
    await page.evaluate(() => game.ui.close())
    // On a slow runner a window has been found gone, or deaf to its key at first: opened and asked again till it shows,
    // and if it never does, the failure says what was on the screen instead.
    await expect(async () => {
      await page.evaluate((id) => {
        if (game.ui.openId.value !== id) game.ui.open(id)
      }, id)
      if (key && !(await page.locator('.cl-turn').count())) await page.keyboard.press(key)
      await expect.poll(() => out(inner, box), { timeout: 15_000 }).not.toBeNull()
    })
      .toPass({ timeout: 90_000 })
      .catch(async (e: Error) => {
        const now = await page.evaluate(() => `${game.ui.openId.value}: ${document.querySelector('.cl-ui')?.textContent?.slice(0, 300)}`)
        throw new Error(`${inner} in ${id}; on the screen: ${now}\n${e.message}`)
      })
    // looked at once it has settled and been walked through: Safari lays a row out right at first, and wrong when it is drawn anew
    if (!key) await page.keyboard.press('ArrowDown')
    await page.waitForTimeout(900)
    expect(await out(inner, box), `${inner} in ${id}`).toBeLessThan(1)
  }
})
