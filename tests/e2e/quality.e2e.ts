/**
 * The quality levels at their ends: Low (what phones and weak laptops get) and Ultra (all on). Each
 * frame — the island and the house — stays within its level's budget of draw calls and triangles.
 * High is measured by the walk in rooms.e2e.ts.
 */
import { expect, test } from '@playwright/test'
import { offline } from './offline'
import { frame, gameUrl, NOISE, run, settled, skipLesson, type G } from './walk'

declare const game: G
test.setTimeout(900_000)

/**
 * About 1.5 × what a frame cost when set (0.33, Chromium, 1100 × 700, default zoom): Low — island
 * 87 calls / 345 k triangles, house 54 / 23 k (no shadows, no effect passes, things as plain voxel
 * faces); Ultra — island 188 / 1095 k, house 114 / 77 k (the first lamp's shadow costs about 50 calls).
 * 0.34 (bushes, wildflowers, motes; 1280 × 720): Low — island 90 / 360 k; Ultra — island 216 / 1309 k.
 * 0.46 (the perspective camera everywhere, the liquid glass, the lighthouse): Low — island 121–131
 * calls on CI between runs (where the residents stand), so 150.
 * 0.47 (the player a skinned 30 k-triangle character; on Low its 7 k file): Ultra — house 104 / 277 k,
 * the body drawn some 9 times (the picture, its silhouette, the sun's shadow and the lamp's six
 * shadow faces), so 320 k; Low — house 46 / 16 k.
 * 0.54 (simple shadows on Low, detailed trees, lawn grass, petaled flowers): Low — island 178 calls /
 * 705k tris; Medium — island 268 / 1.26M, house 74 / 63k; Ultra — island 294 / 1.68M.
 * Raise on purpose, with a reason.
 */
const BUDGETS = {
  low: { island: { calls: 220, triangles: 950_000 }, room: { calls: 80, triangles: 35_000 } },
  medium: { island: { calls: 320, triangles: 1_750_000 }, room: { calls: 110, triangles: 140_000 } },
  ultra: { island: { calls: 340, triangles: 2_500_000 }, room: { calls: 170, triangles: 320_000 } },
} as const

for (const [level, budget] of Object.entries(BUDGETS)) {
  test(`a frame on ${level} stays within its budget`, async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'budgets are measured in Chromium (WebKit plays the walks in rooms and onboarding)')
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
    })
    await offline(page)
    await page.addInitScript((q) => localStorage.setItem('cl-settings', JSON.stringify({ quality: q })), level)
    await page.goto(gameUrl())
    await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
    await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
    // neighbours stay at home: where they wander would make the cost a matter of luck
    expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
    await settled(page, null)
    await run(page, 'time 11:00')
    await skipLesson(page)

    const island = await frame(page, `${browserName} ${level} island`)
    info.annotations.push({ type: `${level} island frame`, description: JSON.stringify(island) })
    expect(island.calls).toBeLessThan(budget.island.calls)
    expect(island.triangles).toBeLessThan(budget.island.triangles)

    await run(page, 'house in')
    await settled(page, 'house:home')
    const room = await frame(page, `${browserName} ${level} house`)
    info.annotations.push({ type: `${level} house frame`, description: JSON.stringify(room) })
    expect(room.calls).toBeLessThan(budget.room.calls)
    expect(room.triangles).toBeLessThan(budget.room.triangles)

    expect(errors).toEqual([])
  })
}
