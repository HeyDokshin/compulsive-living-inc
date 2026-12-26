/**
 * What the walks share: the game's handle as tests see it, waiting for a place to settle, and the
 * cost of a frame (draw calls and triangles, all passes).
 */
import { expect, test as base, type Page } from '@playwright/test'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

// errors the browser prints about the software GPU, not about the game
export const NOISE = /GL Driver|GPU stall|swiftshader|WebGL: |Automatic fallback to software|ReadPixels|TUNNEL/i

/**
 * The walks' `test`: what the page throws and what it writes to the console as an error is gathered from the
 * start (`errors`), and a walk that leaves any has failed — checked as the test ends, so one that stopped half
 * way still says what the page had written by then.
 */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
      page.on('console', (m) => {
        if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
      })
      await use(errors)
      expect(errors, 'errors the page wrote').toEqual([])
    },
    { auto: true },
  ],
})

export type G = {
  sessions: { session: { slot: string }; save(): Promise<unknown>; load(slot: string): Promise<void> }
  title: { create(o: { name: string; player: string; seed: number; intro?: boolean }): Promise<void> }
  ui: { open(id: string): void; close(): void }
  devConsole: { execute(line: string): Promise<void> }
  interiors: { current: string | null; area(id: string): { x: number; z: number } }
  changingPlace: boolean
  world: { onIsland: boolean; surfaceY(x: number, z: number): number }
  renderer: {
    chunks: { pending: number }
    iso: { shotWeight: number }
    frameStats(): FrameCost
    scene: { getObjectByName(n: string): unknown; traverseVisible(each: (o: { isSprite?: boolean }) => void): void }
  }
  entities: { world: { with(...c: string[]): Iterable<{ transform: { x: number; y: number; z: number; rotY: number } }> } }
  engineConfig: { camera: { zoom: number } }
  scheduler: { setEnabled(id: string, on: boolean): boolean }
  registries: { get(name: string): { all(): Array<Record<string, unknown>>; has(id: string): boolean } }
}
declare const game: G

/** The built game as players open it; `test` adds `?test` (no day's summary popping up, see Game.testing). */
export const gameUrl = (test = true): string =>
  (process.env.GAME_TEST_PORT ? 'http://127.0.0.1:' + Number(process.env.GAME_TEST_PORT) + '/' : pathToFileURL(resolve('dist/index.html')).href) +
  (test ? '?test' : '')

export const run = (page: Page, line: string) => page.evaluate((l) => game.devConsole.execute(l), line)
// the software GPU of a shared CI runner draws the HDR picture in seconds a frame: waits are in minutes
export const WAIT = 150_000

/** Wait until the veil is down and the place is meshed. */
export async function settled(page: Page, place: string | null, timeout = WAIT): Promise<void> {
  await page.waitForFunction((p) => game.interiors.current === p && !game.changingPlace && game.renderer.chunks.pending === 0, place, { timeout })
  await page.waitForTimeout(800)
  await page.evaluate(() => game.ui.close())
}

/**
 * The game has drawn the player where a test has just put them: the cell in front (what the action key acts on) is
 * worked out with a frame. By frames, not by the clock: on a CI runner a frame takes seconds, and a key pressed
 * before it acts on the cell the player stood by earlier.
 */
export const seen = (page: Page): Promise<void> =>
  page.evaluate(async () => {
    const frame = () => new Promise((r) => requestAnimationFrame(r))
    const [p] = game.entities.world.with('player', 'transform', 'view') as Iterable<{
      transform: { x: number; z: number }
      view: { position: { x: number; z: number } }
    }>
    const off = () => Math.hypot(p!.view.position.x - p!.transform.x, p!.view.position.z - p!.transform.z)
    do await frame()
    while (off() > 0.05)
    // one more whole frame of the game, whichever of us is called first in it
    for (let i = 0; i < 2; i++) await frame()
  })

/**
 * So many of the game's own seconds have passed: a frame moves the game a quarter of a second at most
 * (`GameLoop`), so on a CI runner, where a frame takes seconds, a wait by the clock may be no frame at all —
 * and what was to happen in the meantime (a scene starting, a thing sliding to rest) has not. By frames instead.
 */
export const lived = (page: Page, seconds: number): Promise<void> =>
  page.evaluate(async (seconds) => {
    const frame = () => new Promise<number>((r) => requestAnimationFrame(r))
    for (let last = await frame(), lived = 0; lived < seconds;) {
      const now = await frame()
      lived += Math.min(0.25, (now - last) / 1000)
      last = now
    }
  }, seconds)

/** What a frame cost: the whole, and each pass (the shadow maps, the scene, the full-screen passes, the glass). */
export interface FrameCost {
  calls: number
  triangles: number
  passes: Record<'shadows' | 'scene' | 'post' | 'glass', { calls: number; triangles: number }>
}

/** The frame's cost once the scene has settled (models finish loading after the meshes). */
export async function frame(page: Page, label: string): Promise<FrameCost> {
  await page.waitForTimeout(3000)
  // the median of a few frames in a row, taken once no chunk is being meshed: a chunk swapped while
  // counting (a jump in time brings snow, wear, a new season) draws twice for a moment. And once the count holds
  // still: levels of detail fade into each other over some 80 frames, both drawn, and in software GL the wait
  // above is only a few frames. A scene that never holds still is counted as it is.
  const f = await page.evaluate(
    () =>
      new Promise<FrameCost>((done) => {
        const FRAMES = 13
        let seen: FrameCost[] = []
        let left = 150
        const restless = () => {
          const n = seen.map((s) => s.triangles)
          return Math.max(...n) > Math.min(...n) * 1.005
        }
        const next = () => {
          left--
          if (game.renderer.chunks.pending > 0 || game.changingPlace) seen = []
          else seen.push(game.renderer.frameStats())
          if (seen.length < FRAMES) return requestAnimationFrame(next)
          if (left > 0 && restless()) {
            seen.shift()
            return requestAnimationFrame(next)
          }
          const mid = (of: (s: FrameCost) => number) => seen.map(of).sort((a, b) => a - b)[FRAMES >> 1]!
          const passes = {} as FrameCost['passes']
          for (const name of Object.keys(seen[0]!.passes) as (keyof FrameCost['passes'])[])
            passes[name] = { calls: mid((s) => s.passes[name].calls), triangles: mid((s) => s.passes[name].triangles) }
          done({ calls: mid((s) => s.calls), triangles: mid((s) => s.triangles), passes })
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

/**
 * The crafting lesson (`skipLesson`) is had already: called as soon as the island is made, for a walk that has no use
 * for it. It starts seconds of the game in, which on High and Ultra are minutes of a runner without a GPU.
 */
export const noLesson = (page: Page): Promise<unknown> =>
  page.evaluate(() => (game as unknown as { time: { claim(key: string): boolean } }).time.claim('crafting:lesson'))

/**
 * A new island's first scene (Капа brings the workbench) starts a few seconds in and takes the camera somewhere
 * else: let it start and skip it, so that a frame is measured where one plays.
 */
export async function skipLesson(page: Page): Promise<void> {
  await page.waitForSelector('.cl-scene-skip', { timeout: WAIT })
  await run(page, 'scene skip')
  await page.waitForSelector('.cl-scene-skip', { state: 'detached', timeout: WAIT })
  // the camera comes back to the player
  await page.waitForFunction(() => game.renderer.iso.shotWeight === 0, null, { timeout: WAIT })
}
