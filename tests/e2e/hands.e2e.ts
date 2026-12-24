/**
 * What one does with one's hands and feet, by real keys and clicks: digging in snow and in summer with either shovel, dig spots,
 * after a load as well; taking hold of furniture, pushing and pulling it by half cells; a bed lying over two cells; not
 * walking through people.
 */
import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { offline } from './offline'
import { gameUrl, NOISE, run, seen, settled, WAIT, type G } from './walk'

type T = { x: number; y: number; z: number; rotY: number }
type Ent = {
  transform: T
  player?: unknown
  blocker?: { w: number; d: number; h: number }
  biped?: { speed: number; action?: unknown; grip?: string | null }
  decor?: { piece: string }
  view?: { visible: boolean }
  villager?: unknown
}
type Game = Omit<G, 'entities' | 'world'> & {
  time: { claim(id: string): void; setDate(y: number, m: number, d: number): void }
  entities: { world: { with(...c: string[]): Iterable<Ent>; has(e: unknown): boolean } }
  world: {
    onIsland: boolean
    voxels: { sizeX: number; sizeZ: number }
    surfaceY(x: number, z: number): number
    getBlock(x: number, y: number, z: number): string
  }
  renderer: {
    iso: { target: { x: number; z: number; clone(): object }; screenToWorldDir(r: number, u: number, out: object): { x: number } }
    pick(x: number, y: number): { x: number; z: number; t: number } | null
    pickThing(x: number, y: number, within: number, wants: (hit: { entity: Ent }) => boolean): unknown
  }
  events: { on(name: string, fn: (e: { id: string; ctx?: { actor?: Ent } }) => void): void }
  services: {
    get(id: 'items:inventory'): {
      held(actor: unknown): string | null
      count(actor: unknown, id: string): number
      add(actor: unknown, id: string, count: number, opts: { quiet: boolean }): number
      equip(actor: unknown, slot: number): void
      of(actor: unknown): { slots: Array<{ id: string } | null> }
    }
    get(id: 'decor:pieces'): {
      place(piece: string, variant: string, x: number, z: number, rotY?: number): Ent | null
      rect(e: Ent): { x0: number; z0: number; x1: number; z1: number }
    }
  }
}
declare const game: Game
test.setTimeout(900_000)
test.use({ viewport: { width: 1000, height: 640 } })

const me = (page: Page) =>
  page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    return { x: p.transform.x, z: p.transform.z, grip: p.biped?.grip ?? null, speed: p.biped?.speed ?? 0 }
  })
const acts = (page: Page) => page.evaluate(() => (globalThis as unknown as { acts: string[] }).acts.slice())
const watch = (page: Page) =>
  page.evaluate(() => {
    ;(globalThis as unknown as { acts: string[] }).acts = []
    game.events.on('interaction:performed', (e) => {
      if (e.ctx?.actor?.player) (globalThis as unknown as { acts: string[] }).acts.push(e.id)
    })
  })
const idle = (page: Page) => page.waitForFunction(() => ![...game.entities.world.with('player', 'transform')][0]!.biped?.action, null, { timeout: WAIT })

/** The neighbours stay where they are (until let go): on a slow machine one strolls into the cell about to be dug, and a click talks to them. */
const pin = (page: Page) =>
  page.evaluate(() => {
    const at = new WeakMap<Ent, T>()
    ;(globalThis as unknown as { pin: unknown }).pin = setInterval(() => {
      for (const e of game.entities.world.with('biped', 'transform')) {
        if (e.player) continue
        if (!at.has(e)) at.set(e, { ...e.transform })
        Object.assign(e.transform, at.get(e))
      }
    }, 4)
  })
const unpin = (page: Page) => page.evaluate(() => clearInterval((globalThis as unknown as { pin: number }).pin))

/**
 * Stand the player west of the nearest patch of level grass with nothing on it, facing it. The whole island is
 * searched, ring by ring: in summer insects and visitors move about, and on a slow machine the first rings can
 * all be taken. If there is no such patch at all, the error says how many were level and how many were free.
 */
const atGrass = (page: Page, forClick = false) =>
  page.evaluate((forClick) => {
    const player = [...game.entities.world.with('player', 'transform')][0]!
    const { x, z } = player.transform
    const things = [...game.entities.world.with('transform')].filter((e) => e !== player)
    const reach = Math.max(game.world.voxels.sizeX, game.world.voxels.sizeZ)
    let level = 0
    for (let r = 1; r < reach; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          // the ring only: what is nearer was looked at already
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue
          const cx = Math.floor(x) + i
          const cz = Math.floor(z) + j
          if (cx < 5 || cz < 3 || cx >= game.world.voxels.sizeX - 5 || cz >= game.world.voxels.sizeZ - 3) continue
          const y = game.world.surfaceY(cx, cz)
          let plain = true
          for (let a = -4; a <= 4 && plain; a++)
            for (let b = -2; b <= 2 && plain; b++)
              plain = game.world.surfaceY(cx + a, cz + b) === y && game.world.getBlock(cx + a, y - 1, cz + b) === 'core:grass'
          if (!plain) continue
          level++
          // A roof can cover the target even when the building centre is outside the patch.
          const taken = things.some(({ transform: t, blocker }) => {
            if (Math.abs(t.x - cx) < 4.5 && Math.abs(t.z - cz - 0.5) < 2.6) return true
            if (!forClick || !blocker || blocker.h < 3) return false
            return Math.abs(t.x - cx - 0.5) < blocker.w / 2 + blocker.h && Math.abs(t.z - cz - 0.5) < blocker.d / 2 + blocker.h
          })
          if (taken) continue
          Object.assign(player.transform, { x: cx - 0.5, y, z: cz + 0.5, rotY: Math.PI / 2 })
          return { x: cx, y: y - 1, z: cz }
        }
    throw new Error(`no free patch of level grass on the island: ${level} level, all taken by ${things.length} things`)
  }, forClick)
/** The player is seen where they were put, and the camera has come to rest there. */
const still = async (page: Page) => {
  await seen(page)
  await page.evaluate(async () => {
    const cam = game.renderer.iso
    for (let quiet = 0, x = 0, z = 0; quiet < 4;) {
      await new Promise((r) => setTimeout(r, 200))
      await new Promise((r) => requestAnimationFrame(r))
      quiet = Math.hypot(cam.target.x - x, cam.target.z - z) < 0.01 ? quiet + 1 : 0
      x = cam.target.x
      z = cam.target.z
    }
  })
}
/** Where on the screen a cell is clicked. */
const onScreen = (page: Page, c: { x: number; z: number }) =>
  page.evaluate(({ x, z }) => {
    const points: { x: number; y: number }[] = []
    let sx = 0
    let sy = 0
    for (let py = 60; py < innerHeight - 110; py += 6)
      for (let px = 40; px < innerWidth - 40; px += 6) {
        const hit = game.renderer.pick(px, py)
        if (hit?.x !== x || hit.z !== z) continue
        if (game.renderer.pickThing(px, py, hit.t, ({ entity }) => !entity.player)) continue
        points.push({ x: px, y: py })
        sx += px
        sy += py
      }
    if (!points.length) return null
    // The centroid itself can be hidden. Click a ray we actually checked.
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x - sx / points.length, p.y - sy / points.length)
    return points.reduce((best, p) => (distance(p) < distance(best) ? p : best))
  }, c)

/** A new island, the lesson done; what the player does is watched. Returns the errors the browser wrote and a picture of a step. */
async function start(page: Page, info: TestInfo) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
  page.on('console', (m) => {
    if (m.type() === 'error' && !NOISE.test(m.text())) errors.push(m.text())
  })
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })
  await offline(page)
  await page.addInitScript(() => {
    navigator.getGamepads = () => []
    localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' }))
  })
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Проверка', player: 'Тест', seed: 7, intro: false }))
  await page.evaluate(() => game.time.claim('crafting:lesson'))
  await settled(page, null)
  await watch(page)

  return { errors, shot }
}

/** The keys that walk east and west, whichever way the camera looks. */
const directions = (page: Page) =>
  page.evaluate(() => {
    const cam = game.renderer.iso
    const all = [
      ['KeyW', 0, 1],
      ['KeyS', 0, -1],
      ['KeyA', -1, 0],
      ['KeyD', 1, 0],
    ] as const
    const by = all.map(([k, r, u]) => ({ k, x: cam.screenToWorldDir(r, u, cam.target.clone()).x })).sort((a, b) => b.x - a.x)
    return [by[0]!.k, by[3]!.k]
  })

/** Digging by real keys and clicks: with the small shovel or the big one, at a dig spot. */
function digging(page: Page) {
  const strike = async (go: () => Promise<unknown>) => {
    const n = (await acts(page)).length
    await go()
    await page.waitForFunction((k) => (globalThis as unknown as { acts: string[] }).acts.length > k, n, { timeout: 20_000 }).catch(() => {})
    await idle(page)
    return (await acts(page)).slice(n).at(-1) ?? 'nothing'
  }
  /** The same number again would put the tool away. */
  const take = async (key: string) => {
    const want = key === 'Digit1' ? 'core:shovel' : 'landscaping:big_shovel'
    const held = () => page.evaluate(() => game.services.get('items:inventory').held([...game.entities.world.with('player', 'transform')][0]))
    // (the big shovel is no longer in the starting kit: the island office sends it — here it is simply given and taken in hand)
    if (key !== 'Digit1' && (await held()) !== want)
      await page.evaluate((id) => {
        const inv = game.services.get('items:inventory')
        const me = [...game.entities.world.with('player', 'transform')][0]
        if (!inv.count(me, id)) inv.add(me, id, 1, { quiet: true })
        inv.equip(
          me,
          inv.of(me).slots.findIndex((s) => s?.id === id),
        )
      }, want)
    else if ((await held()) !== want) await page.keyboard.press(key)
    expect(await held()).toBe(want)
  }
  const digs = async (key: string, how: 'key' | 'click', label: string) => {
    const c = await atGrass(page, how === 'click')
    expect(c, label).not.toBeNull()
    await take(key)
    await still(page)
    const go = async () => {
      if (how === 'key') return page.keyboard.press('KeyE')
      const at = await onScreen(page, c!)
      expect(at, `${label}: on the screen`).not.toBeNull()
      await page.mouse.click(at!.x, at!.y)
    }
    let did = await strike(go)
    if (did.startsWith('meadow:')) did = await strike(go)
    const state = await page.evaluate(() => {
      const p = [...game.entities.world.with('player', 'transform')][0]!
      const ui = game.ui as unknown as { modalOpen?: { value: boolean } }
      return { at: p.transform, modal: ui.modalOpen?.value, held: game.services.get('items:inventory').held(p) }
    })
    // (the big one heaps up or digs away, by its mode)
    expect(did, `${label}: ${JSON.stringify({ c, ...state })}`).toMatch(key === 'Digit1' ? /^landscaping:hole$/ : /^landscaping:(raise|lower)$/)
    if (key === 'Digit1') expect(await page.evaluate(({ x, y, z }) => game.world.getBlock(x, y, z), c!), label).toBe('air')
  }
  const spots = async (label: string) => {
    const left = () =>
      page.evaluate(() => [...game.entities.world.with('digSpot', 'transform')].map((e) => ({ x: Math.floor(e.transform.x), z: Math.floor(e.transform.z) })))
    const all = await left()
    expect(all.length, label).toBeGreaterThan(0)
    await take('Digit1')
    // from a side one can stand at (there may be a tree or the sea at another)
    for (const c of all)
      for (const [dx, dz] of [
        [-1, 0],
        [0, -1],
        [1, 0],
        [0, 1],
      ] as const) {
        const to = { x: c.x + dx + 0.5, z: c.z + dz + 0.5 }
        const level = await page.evaluate(
          ({ c, to, dx, dz }) => {
            const y = game.world.surfaceY(c.x, c.z)
            if (game.world.surfaceY(Math.floor(to.x), Math.floor(to.z)) !== y) return false
            Object.assign([...game.entities.world.with('player', 'transform')][0]!.transform, { ...to, y, rotY: Math.atan2(-dx, -dz) })
            return true
          },
          { c, to, dx, dz },
        )
        if (!level) continue
        await page.waitForTimeout(1200)
        await seen(page)
        const here = await me(page)
        if (Math.hypot(here.x - to.x, here.z - to.z) > 0.1) continue
        expect(await strike(() => page.keyboard.press('KeyE')), label).toBe('nature:dig_spot')
        expect((await left()).length, label).toBe(all.length - 1)
        return
      }
    throw new Error(`${label}: no spot one can stand at`)
  }
  return { digs, spots }
}

/** A date and the hour of the day: the island redrawn for its season. */
async function season(page: Page, date: readonly [number, number, number]) {
  await page.evaluate((to) => game.time.setDate(...(to as [number, number, number])), date)
  await page.waitForTimeout(2000)
  await settled(page, null)
  await run(page, 'time 11:00')
  await page.waitForTimeout(2500)
  await page.evaluate(() => game.ui.close())
}

for (const [label, date] of [
  ['winter', [2027, 1, 20]],
  ['summer', [2027, 7, 10]],
] as const)
  test(`digging in ${label}: either shovel, by key and by click, and a dig spot`, async ({ page }, info) => {
    const { errors } = await start(page, info)
    const { digs, spots } = digging(page)
    // the neighbours are held still where the season's 11:00 puts them, not where the device's hour had them
    await season(page, date)
    await pin(page)
    await digs('Digit1', 'key', `${label}, shovel, key`)
    await digs('Digit1', 'click', `${label}, shovel, click`)
    await digs('Digit6', 'key', `${label}, big shovel, key`)
    await spots(`${label}, dig spot`)
    expect(errors).toEqual([])
  })

test('digging after a save and a load', async ({ page }, info) => {
  const { errors, shot } = await start(page, info)
  await pin(page)
  const { digs } = digging(page)
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, null)
  await digs('Digit1', 'key', 'after a load')
  await unpin(page)
  await shot('dug')
  expect(errors).toEqual([])
})

test('furniture: held, pushed and pulled by half cells; a bed over two cells, also from an old save', async ({ page }, info) => {
  const { errors, shot } = await start(page, info)
  const [east, west] = await directions(page)
  const c = (await atGrass(page))!
  const thing = (piece: string, dx = 0) =>
    page.evaluate(
      ({ piece, x, z }) => {
        const e = game.services.get('decor:pieces').place(piece, '', x, z)
        ;(globalThis as unknown as { thing: Ent | null }).thing = e
        return !!e
      },
      { piece, x: c.x + dx, z: c.z },
    )
  const at = () => page.evaluate(() => ({ ...(globalThis as unknown as { thing: Ent }).thing.transform }))
  expect(await thing('decor:table')).toBe(true)
  await still(page)
  // (the last steps have died away: in front of it again)
  await page.evaluate(
    ({ x, z }) => Object.assign([...game.entities.world.with('player', 'transform')][0]!.transform, { x: x - 0.5, z: z + 0.5, rotY: Math.PI / 2 }),
    c,
  )
  await page.waitForTimeout(800)
  await seen(page)
  const was = await at()
  await page.keyboard.down('KeyE')
  const gripped = () => !![...game.entities.world.with('player', 'transform')][0]!.biped?.grip
  await page.waitForFunction(gripped, null, { timeout: 30_000 }).catch(async () => {
    await shot('no grip')
    throw new Error(`no grip: ${JSON.stringify({ c, was, me: await me(page), acts: (await acts(page)).slice(-3) })}`)
  })
  await page.waitForTimeout(700)
  expect((await at()).x, 'held, it stays').toBe(was.x)
  await shot('holding')
  await page.keyboard.down(east!)
  await page.waitForFunction((x) => (globalThis as unknown as { thing: Ent }).thing.transform.x >= x + 0.5, was.x, { timeout: WAIT })
  await shot('pushing')
  await page.keyboard.up(east!)
  await page.waitForTimeout(800)
  const pushed = await at()
  expect((pushed.x - was.x) % 0.5, 'by half cells').toBe(0)
  await page.keyboard.down(west!)
  await page.waitForFunction((x) => (globalThis as unknown as { thing: Ent }).thing.transform.x <= x - 0.5, pushed.x, { timeout: WAIT })
  expect((await me(page)).grip).toBe('pull')
  await shot('pulling')
  await page.keyboard.up(west!)
  await page.waitForTimeout(800)
  await page.keyboard.up('KeyE')
  await page.waitForFunction(() => ![...game.entities.world.with('player', 'transform')][0]!.biped?.grip, null, { timeout: WAIT })
  const rest = await at()
  expect(rest.x).toBeLessThan(pushed.x)
  expect((await me(page)).x, 'in front of it, not in it').toBeLessThan(rest.x - 0.5)

  // a bed takes two cells
  await page.evaluate(() => (game.entities as unknown as { despawn(e: unknown): void }).despawn((globalThis as unknown as { thing: Ent }).thing))
  expect(await thing('decor:bed', 1)).toBe(true)
  const r = await page.evaluate(() => game.services.get('decor:pieces').rect((globalThis as unknown as { thing: Ent }).thing))
  expect([r.x1 - r.x0, r.z1 - r.z0]).toEqual([1, 2])
  await page.waitForTimeout(800)
  await shot('bed')

  // an island saved when a bed took one cell: it finds room for the whole of it
  const before = await page.evaluate(() => {
    const e = (globalThis as unknown as { thing: Ent & { blocker?: object } }).thing
    e.blocker = { w: 1, d: 1, h: 2 }
    e.transform.z = Math.floor(e.transform.z) + 0.5
    return { x: e.transform.x, z: e.transform.z }
  })
  await page.evaluate(() => game.sessions.save())
  await page.evaluate(() => game.sessions.load(game.sessions.session.slot))
  await settled(page, null)
  const after = await page.evaluate(() => {
    const e = [...game.entities.world.with('decor', 'transform')].find((d) => d.decor!.piece === 'decor:bed' && Math.abs(d.transform.x) < 200) as Ent & {
      blocker: object
    }
    return { ...e.transform, blocker: e.blocker }
  })
  expect(after.blocker).toMatchObject({ w: 1, d: 2, loose: true })
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThanOrEqual(0.5)

  expect(errors).toEqual([])
})

test('a neighbour in the way: one stops or goes round, never through, and is never shut in', async ({ page }, info) => {
  const { errors, shot } = await start(page, info)
  const lane = (await atGrass(page))!
  await still(page)
  const [east] = await directions(page)
  // a neighbour stands in the way: one stops at them or goes round, never through…
  const npc = await page.evaluate((c) => {
    const n = [...game.entities.world.with('biped', 'transform')].find((e) => !e.player)!
    const g = globalThis as unknown as { npc: Ent; hold: unknown }
    g.npc = n
    g.hold = setInterval(() => Object.assign(n.transform, { x: c.x + 1.5, y: c.y + 1, z: c.z + 0.5 }), 4)
    return { x: c.x + 1.5, z: c.z + 0.5 }
  }, lane)
  await page.waitForFunction(() => (globalThis as unknown as { npc: Ent }).npc.view?.visible, null, { timeout: WAIT })
  await page.keyboard.down(east!)
  await page.waitForFunction((x) => [...game.entities.world.with('player', 'transform')][0]!.transform.x > x - 0.7, npc.x, { timeout: WAIT })
  const p = await me(page)
  await shot('in the way')
  expect(Math.hypot(p.x - npc.x, p.z - npc.z)).toBeGreaterThan(0.5)
  // …but nobody shuts them in: a while of it, and they are past
  await page.waitForFunction((x) => [...game.entities.world.with('player', 'transform')][0]!.transform.x > x + 0.6, npc.x, { timeout: WAIT })
  await page.keyboard.up(east!)
  await page.evaluate(() => clearInterval((globalThis as unknown as { hold: number }).hold))
  expect(errors).toEqual([])
})
