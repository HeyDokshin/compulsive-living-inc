/**
 * An island from the previous release keeps playing in this one (GitHub only; the workflow builds
 * the newest release this commit comes after into `OLD_DIST`). The old game makes an island and plays it:
 * the encyclopedia and the museum filled, a chapter of every neighbour's story, a step of a project, a trip
 * to an islet with its riddles solved, a few days lived — then saves. This build takes that file, loads it
 * and saves it again. Nothing may be lost on the way: the island's name and player, its days, every
 * plugin's data (the played ones no smaller than they were) and every entity — and no errors.
 *
 *   OLD_DIST=old/dist/index.html npm run e2e:ci -- save-compat --project chromium
 */
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { expect, test, type Browser, type Page } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, lived, NOISE, settled, type G } from '../e2e/walk'

type Compat = G & {
  sessions: G['sessions'] & {
    session: { slot: string; name: string; player: string; playTime: number }
    exportSlot(slot?: string): Promise<string>
    replaceFromFile?(text: string): Promise<void>
    load(slot?: string): Promise<void>
  }
  time: { now(): { dayIndex: number } }
  registries: { get(name: string): { all(): Array<{ id: string }> } }
}
declare const game: Compat

/** Plugins a played island has data in: what a save loses there is the player's progress. */
const PLAYED = ['collection', 'museum', 'stories', 'projects', 'expeditions']

interface Summary {
  name: string
  player: string
  format: number
  plugins: string[]
  /** What stands on the island, and the wild flowers that wait under the snow for spring (the garden keeps those). */
  entities: number
  /** The flowers among them, each its species and color. */
  flowers: string[]
  days: number
  /** How much each played plugin holds: its data's values, counted. */
  played: Record<string, number>
}
/** The values in a piece of data, however deep (a lost record or entry makes it smaller). */
const values = (v: unknown): number => (v && typeof v === 'object' ? Object.values(v).reduce((n: number, x) => n + values(x), 0) : 1)
interface Flower {
  species: string
  color: string
}
const summary = (text: string): Summary => {
  const d = JSON.parse(text) as {
    format: number
    meta: { name: string; player?: string }
    plugins: Record<string, { data: unknown }>
    entities: Array<{ components: { flower?: Flower } }>
  }
  const time = d.plugins['engine:time']?.data as { lastDayIndex: number } | undefined
  const asleep = (d.plugins['garden']?.data as { over?: Flower[] } | undefined)?.over ?? []
  const flowers = [...d.entities.flatMap((e) => e.components.flower ?? []), ...asleep]
  return {
    name: d.meta.name,
    player: d.meta.player ?? '',
    format: d.format,
    plugins: Object.keys(d.plugins).sort(),
    entities: d.entities.length + asleep.length,
    flowers: flowers.map((f) => `${f.species} ${f.color}`).sort(),
    days: time?.lastDayIndex ?? -1,
    played: Object.fromEntries(PLAYED.map((p) => [p, d.plugins[p] ? values(d.plugins[p].data) : 0])),
  }
}

/** Console lines on the old game; one it does not know (an older release) is passed by. */
async function play(page: Page, lines: string[]): Promise<void> {
  for (const line of lines)
    await page.evaluate(async (l) => {
      try {
        await game.devConsole.execute(l)
      } catch {
        // not in this release
      }
    }, line)
}

async function open(browser: Browser, url: string): Promise<{ page: Page; errors: string[]; close(): Promise<void> }> {
  // each build in its own profile: the two must not share a saves database
  const context = await browser.newContext({ viewport: { width: 900, height: 560 } })
  const page = await context.newPage()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(url)
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  return { page, errors, close: () => context.close() }
}

test('an island saved by the previous release loads, plays and saves here', async ({ browser }) => {
  const oldDist = process.env.OLD_DIST
  test.skip(!oldDist, 'OLD_DIST (the previous release, built) is not given')

  // --- the previous release makes an island and lives on it ------------------------------------
  const old = await open(browser, pathToFileURL(resolve(oldDist!)).href + '?test')
  await old.page.evaluate(() => game.title.create({ name: 'Старый', player: 'Тест', seed: 5, intro: false }))
  await settled(old.page, null)
  await play(old.page, ['bells 12345', 'time 10:00', 'catch all', 'museum all', 'projects fill'])
  // a chapter of each story (one that cannot go on yet is passed by)
  const arcs = await old.page.evaluate(() => {
    try {
      return game.registries
        .get('stories:arcs')
        .all()
        .map((a) => a.id)
    } catch {
      return []
    }
  })
  await play(
    old.page,
    arcs.map((a) => `stories next ${a}`),
  )
  // an islet: there, its riddles solved, and back
  await play(old.page, ['expedition caves'])
  await settled(old.page, 'expeditions:caves')
  await play(old.page, ['expedition solve', 'expedition home'])
  await settled(old.page, null)
  await play(old.page, ['time +3d'])
  await lived(old.page, 1.5)
  await old.page.evaluate(() => game.sessions.save())
  const before = await old.page.evaluate(() => game.sessions.exportSlot(game.sessions.session.slot))
  expect(old.errors).toEqual([])
  await old.close()
  const was = summary(before)
  console.log(`[compat] previous release: ${JSON.stringify({ ...was, plugins: was.plugins.length, flowers: was.flowers.length })}`)
  // the island was played: there is progress to lose
  for (const p of PLAYED) expect(was.played[p], `${p} has data on the old island`).toBeGreaterThan(0)

  // --- this build loads it ---------------------------------------------------------------------
  const now = await open(browser, gameUrl())
  await now.page.evaluate(async (text) => {
    await game.sessions.replaceFromFile!(text)
    await game.sessions.load()
  }, before)
  await settled(now.page, null)
  const loaded = await now.page.evaluate(() => ({ name: game.sessions.session.name, player: game.sessions.session.player, day: game.time.now().dayIndex }))
  expect(loaded.name).toBe(was.name)
  expect(loaded.player).toBe(was.player)
  expect(loaded.day).toBeGreaterThanOrEqual(was.days)

  // --- and saves it again: nothing lost ----------------------------------------------------------
  await now.page.evaluate(() => game.sessions.save())
  const after = summary(await now.page.evaluate(() => game.sessions.exportSlot()))
  console.log(`[compat] this build: ${JSON.stringify({ ...after, plugins: after.plugins.length, flowers: after.flowers.length })}`)
  expect(after.format).toBeGreaterThanOrEqual(was.format)
  expect(was.plugins.filter((p) => !after.plugins.includes(p))).toEqual([])
  // migrations may add fields, never drop what was played
  for (const p of PLAYED) expect(after.played[p], `${p} keeps its data`).toBeGreaterThanOrEqual(was.played[p]!)
  // plants grow, weeds come up, villagers move: a few may come and go, but nothing is wiped
  expect(after.entities).toBeGreaterThanOrEqual(Math.floor(was.entities * 0.9))
  expect(was.flowers.length, 'the old island has flowers').toBeGreaterThan(0)
  // every flower is still there, in bloom or under the snow (the rain may have bred more)
  const lost = [...was.flowers]
  for (const f of after.flowers) if (lost.includes(f)) lost.splice(lost.indexOf(f), 1)
  expect(lost).toEqual([])
  expect(now.errors).toEqual([])
  await now.close()
})
