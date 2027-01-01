/**
 * The quality levels at their ends: Low (what phones and weak laptops get) and Ultra (all on). Each
 * frame — the island and the house — stays within its level's budget of draw calls and triangles.
 * High is measured by the walk in rooms.e2e.ts.
 */
import { expect } from '@playwright/test'
import { offline } from './offline'
import { frame, gameUrl, noLesson, run, settled, test, type FrameCost, type G } from './walk'

declare const game: G
test.setTimeout(900_000)
/** A change of place takes many frames, and on Ultra, with water in view, each draws the scene twice: in software GL that is minutes. */
const SETTLE = 400_000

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
 * 0.80 (the cost by pass, `Renderer.frameStats().passes`): the shadow maps are about a third of an island
 * frame's calls and nearly half its triangles. Low — island shadows 84 / 436k, scene 112 / 401k; house 4 / 9k
 * and 44 / 17k. Medium — island 93 / 568k and 144 / 713k; house 3 / 32k and 44 / 67k. Ultra — island
 * 93 / 716k and 147 / 1.02M; house 21 / 222k (the lamp's six faces) and 44 / 67k. The full-screen passes
 * are 26 calls wherever effects are on, the glass 2.
 * 0.82 (the water refracts what is under it, Ultra only: the scene is drawn once more without the water, and
 * that draw counts as the scene's): Ultra — island 372 calls / 2.64M triangles, the scene 257 / 1.93M.
 * Later the second draw is made only while water is inside the camera's view: the island walk's start
 * has none (about 280 calls / 1.75M triangles), so the budgets keep room for a view with water.
 * 0.82 (the grass on Ultra stands 2.5 times thicker, `render.vegetation.grass`): with the refraction, in December
 * under the snow — island 378 / 2.77M, the scene 260 / 2.06M, inside the budget above. In July the grass is not
 * under snow: one draw of the scene is 158 / 1.93M, and with water in view the refraction draws it twice.
 * 0.88 (the horizon in the picture: the world rolls away and the camera sees the island up to its far shore,
 * so more of it is drawn; plants in near and far copies): on CI — Medium island 334 calls / 1.57M, the scene
 * 225 / 1.05M; Ultra island 569 / 4.20M, the scene 460 / 3.54M (it is drawn twice with water in view, and now
 * water is in view). The shadow maps did not grow (80 calls). Low and the rooms are as they were.
 * 0.93 (a new island's home is a tent of cloth, dressed, its lantern over all of it): house on Low 68 / 47k
 * (scene 60 / 30k), Medium 97 / 136k (62 / 90k), Ultra 152 / 413k (the lantern's six faces see everything: 63 / 323k).
 * The Ultra house's shadows were held to 250k (222k when measured): their limit was above the whole frame's.
 * Raise on purpose, with a reason.
 */
const pass = (calls: number, triangles: number) => ({ calls, triangles })
const BUDGETS = {
  low: {
    island: { calls: 220, triangles: 950_000, shadows: pass(130, 650_000), scene: pass(170, 600_000) },
    room: { calls: 90, triangles: 65_000, shadows: pass(12, 24_000), scene: pass(80, 42_000) },
  },
  medium: {
    island: { calls: 390, triangles: 1_900_000, shadows: pass(140, 850_000), scene: pass(270, 1_300_000) },
    room: { calls: 125, triangles: 180_000, shadows: pass(14, 62_000), scene: pass(80, 120_000) },
  },
  ultra: {
    island: { calls: 650, triangles: 4_800_000, shadows: pass(140, 1_070_000), scene: pass(530, 4_100_000) },
    room: { calls: 195, triangles: 520_000, shadows: pass(80, 410_000), scene: pass(80, 120_000) },
  },
} as const
/**
 * Full-screen passes (sky, effects) and the interface's glass: a few quads each, on any level. Ultra has 30, and 11 more in a
 * frame that measures the light for the eye (`LuminanceProbe`, every quarter of a second): where a frame takes longer than
 * that, it may be each of them, and the median counts it (41 on a busy machine).
 */
const QUADS = { post: 45, glass: 6 }

type Budget = (typeof BUDGETS)[keyof typeof BUDGETS]['island' | 'room']
function within(cost: FrameCost, budget: Budget, label: string): void {
  // (the passes first: they say what grew, the whole only that something did)
  for (const name of ['shadows', 'scene'] as const) {
    expect(cost.passes[name].calls, `${label}: ${name} calls`).toBeLessThan(budget[name].calls)
    expect(cost.passes[name].triangles, `${label}: ${name} triangles`).toBeLessThan(budget[name].triangles)
  }
  expect(cost.passes.post.calls, `${label}: full-screen passes`).toBeLessThan(QUADS.post)
  expect(cost.passes.glass.calls, `${label}: glass`).toBeLessThan(QUADS.glass)
  expect(cost.calls, `${label}: calls`).toBeLessThan(budget.calls)
  expect(cost.triangles, `${label}: triangles`).toBeLessThan(budget.triangles)
}

for (const [level, budget] of Object.entries(BUDGETS)) {
  test(`a frame on ${level} stays within its budget`, async ({ page, browserName }, info) => {
    test.skip(browserName !== 'chromium', 'budgets are measured in Chromium (WebKit plays the walks in rooms and onboarding)')
    await offline(page)
    await page.addInitScript((q) => localStorage.setItem('cl-settings', JSON.stringify({ quality: q })), level)
    await page.goto(gameUrl())
    await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
    await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
    await noLesson(page)
    // neighbours stay at home: where they wander would make the cost a matter of luck
    expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
    await settled(page, null, SETTLE)
    await run(page, 'time 11:00')
    // the island's weather goes by the date: on some days it is misty at 11, all hour long (snowfall on 1 January 2027)
    await run(page, 'weather clear')
    // both were set a moment ago and the weather eases in over seconds of the game: the mist there was before
    // (thirty wisps, a draw each) is still going, and a frame counted meanwhile is the cost of a change of
    // weather, not of the clear island at 11 — which has no sprite in view
    await page.waitForFunction(
      () => {
        let sprites = 0
        game.renderer.scene.traverseVisible((o) => {
          if (o.isSprite) sprites++
        })
        return sprites === 0
      },
      null,
      { timeout: SETTLE },
    )

    const island = await frame(page, `${browserName} ${level} island`)
    info.annotations.push({ type: `${level} island frame`, description: JSON.stringify(island) })
    within(island, budget.island, `${level} island`)

    await run(page, 'house in')
    await settled(page, 'house:home', SETTLE)
    const room = await frame(page, `${browserName} ${level} house`)
    info.annotations.push({ type: `${level} house frame`, description: JSON.stringify(room) })
    within(room, budget.room, `${level} house`)
  })
}
