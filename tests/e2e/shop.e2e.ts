/**
 * Тоша's shop as it is used: every thing on show sells what it shows, a sold-out one is gone until the next
 * day, the biggest shop still fits, one can walk round the furniture with Тоша behind and leave by the door —
 * and an island saved with the furniture elsewhere opens with it in its place.
 */
import { expect, type Page } from '@playwright/test'
import { offline } from './offline'
import { frame, gameUrl, noLesson, run, settled, test, WAIT, type G } from './walk'

/** About 1.2 × what it cost when set (HEY-134, High). */
const BUDGET = { calls: 220, triangles: 300_000 }
const SHOP = 'shop:room'

type Good = { id: string; price: number; left: number }
type Shop = {
  keeper(): { position: { x: number; z: number } } | null
  today(): Array<{ goods: Good[] }>
  next(): { bells: number; items: Array<{ item: string; count: number }> } | null
  upgrade(actor: unknown): string
  level(): number
  nameOf(id: string): string
}
type Game = G & {
  services: {
    get(id: 'shop:counter'): Shop
    get(id: 'economy:wallet'): { bells: { value: number } }
    get(id: 'items:inventory'): { add(actor: unknown, id: string, n: number, o?: object): number; count(actor: unknown, id: string): number }
    get(id: 'player:control'): { walkTo?(x: number, z: number): boolean }
  }
  world: { getBlock(x: number, y: number, z: number): string; setBlock(x: number, y: number, z: number, id: string): void }
}
declare const game: Game
test.setTimeout(900_000)

/** What each place sells, by the interaction itself: the item's name in its label, or null. */
const places = (page: Page) =>
  page.evaluate(() => {
    const a = game.interiors.area('shop:room')
    const at = (x: number, z: number) => ({ x: a.x + 2 + x, z: a.z + 3 + z })
    const slots: Array<{ x: number; z: number }> = []
    for (let z = 2; z <= 7; z++) slots.push(at(1, z), at(10, z))
    for (const x of [1, 2, 3, 8, 9, 10]) slots.push(at(x, 1))
    for (const z of [5, 6]) for (const x of [4, 5, 6, 7]) slots.push(at(x, z))
    const buy = game.registries
      .get('interactions')
      .all()
      .find((d) => d.id === 'shop:buy') as unknown as { when(c: object): boolean; label(c: object): string }
    const goods = game.services
      .get('shop:counter')
      .today()
      .flatMap((s) => s.goods)
    return slots.map((c, i) => {
      const g = goods[i]
      return {
        ...c,
        id: g?.id ?? null,
        price: g?.price ?? 0,
        want: g && g.left > 0 ? `Купить: ${game.services.get('shop:counter').nameOf(g.id)} · ${g.price} 🪙` : null,
        got: buy.when(c) ? buy.label(c) : null,
      }
    })
  })
const matches = async (page: Page) => {
  const all = await places(page)
  expect(all.map((p) => p.got)).toEqual(all.map((p) => p.want))
  return all
}
const local = (page: Page) =>
  page.evaluate(() => {
    const a = game.interiors.area('shop:room')
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    const k = game.services.get('shop:counter').keeper()?.position
    return { x: p.x - a.x - 2, z: p.z - a.z - 3, tosha: k ? { x: k.x - a.x - 2, z: k.z - a.z - 3 } : null }
  })

/** Both have got where they were going: neither has moved for a while of drawn frames (a busy machine draws few a second). */
const rested = (page: Page) =>
  page.evaluate(async () => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    const k = game.services.get('shop:counter').keeper()!.position
    for (let still = 0; still < 15;) {
      const was = [p.x, p.z, k.x, k.z]
      await new Promise((drawn) => requestAnimationFrame(drawn))
      still = [p.x, p.z, k.x, k.z].every((v, i) => v === was[i]) ? still + 1 : 0
    }
  })

test('buying, a new day, the biggest shop, a walk round and out', async ({ page, browserName }, info) => {
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })
  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'high' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 120_000 })
  await page.evaluate(() => game.title.create({ name: 'Лавка', player: 'Тест', seed: 7, intro: false }))
  await noLesson(page)
  await settled(page, null)
  await run(page, 'time 11:00')
  await run(page, 'shop in')
  await settled(page, SHOP)

  const cost = await frame(page, `${browserName} shop`)
  expect(cost.calls).toBeLessThan(BUDGET.calls)
  expect(cost.triangles).toBeLessThan(BUDGET.triangles)
  await shot('shop')
  // the picture is measured: from here on a small window, which draws several times faster
  const small = { width: 720, height: 450 }
  await page.setViewportSize(small)

  // --- neighbours' photos are keepsakes, patterned ones too: no shelf (and no reward) takes them
  const photos = await page.evaluate(() =>
    (game.registries.get('items').all() as unknown as { id: string; tags?: string[] }[])
      .filter((i) => i.id.startsWith('villagers:photo_'))
      .map((i) => ({ id: i.id, kept: !!i.tags?.includes('decor:unique') && !i.tags.includes('decor:rare') })),
  )
  expect(photos.length).toBeGreaterThan(0)
  expect(photos.filter((p) => !p.kept)).toEqual([])

  // --- every place sells what stands there; a yes takes the money, gives the thing and empties the place
  const before = await matches(page)
  expect(before.filter((p) => p.got)).toHaveLength(26)
  const first = before[0]!
  const owned = () =>
    page.evaluate((id) => {
      const p = [...game.entities.world.with('player', 'transform')][0]!
      return [game.services.get('items:inventory').count(p, id!), game.services.get('economy:wallet').bells.value] as const
    }, first.id)
  await page.evaluate(() => (game.services.get('economy:wallet').bells.value = 100_000))
  const ask = () =>
    page.evaluate((c) => {
      const buy = game.registries
        .get('interactions')
        .all()
        .find((d) => d.id === 'shop:buy') as unknown as { run(c: object): void }
      buy.run(c)
    }, first)
  const [had, bells] = await owned()
  await ask()
  // the answers are all on the screen and off the window's title, its way out and the HUD, on phones and tablets too
  for (const size of [
    { width: 812, height: 375 },
    { width: 390, height: 844 },
    { width: 1000, height: 640 },
  ]) {
    await page.setViewportSize(size)
    const answers = page.locator('.cl-choices .cl-btn')
    await expect(answers.first()).toBeVisible({ timeout: WAIT })
    const badly = () =>
      page.evaluate(() => {
        const others = [
          ...document.querySelectorAll(
            '.cl-heading, .cl-acts, .cl-slot-hud\\.top > *, .cl-slot-hud\\.topRight > *, .cl-slot-hud\\.topLeft > *, .cl-dock-photo',
          ),
        ]
          .filter((e) => getComputedStyle(e).visibility === 'visible')
          .map((e) => e.getBoundingClientRect())
        return [...document.querySelectorAll('.cl-choices .cl-btn')]
          .filter((b) => {
            const r = b.getBoundingClientRect()
            const out = r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight
            return out || others.some((o) => r.left < o.right && r.right > o.left && r.top < o.bottom && r.bottom > o.top)
          })
          .map((b) => b.textContent)
      })
    await expect.poll(badly, { message: `${size.width}×${size.height}` }).toEqual([])
  }
  await page.setViewportSize(small)
  await page.getByText('Не надо', { exact: true }).click({ timeout: WAIT })
  expect(await owned()).toEqual([had, bells])
  await page.evaluate(() => game.ui.close())
  await ask()
  await page.getByText('Беру!', { exact: true }).click({ timeout: WAIT })
  await expect.poll(async () => (await owned())[0]).toBe(had + 1)
  expect(first.price, 'the thing has a price').toBeGreaterThan(0)
  expect((await owned())[1]).toBe(bells - first.price)
  await page.evaluate(() => game.ui.close())
  await expect.poll(async () => (await places(page))[0]!.got).toBeNull()
  const after = await matches(page)
  expect(after.slice(1).map((p) => p.got)).toEqual(before.slice(1).map((p) => p.got))

  // --- tomorrow the place is filled again
  await run(page, 'day next')
  await expect.poll(async () => (await places(page))[0]!.got, { timeout: WAIT }).not.toBeNull()
  await matches(page)

  // --- round the furniture: Тоша keeps up, and neither stands in it
  for (const [x, z] of [
    [9, 7],
    [9, 4],
    [5, 4],
    // (behind the till; not to 5,2: Тоша has gone there, across from who stands before it, and a walk to her is a talk)
    [7, 2],
    [2, 4],
    [2, 7],
    [8, 7],
  ] as const) {
    const going = await page.evaluate(
      ([x, z]) => {
        const a = game.interiors.area('shop:room')
        return game.services.get('player:control').walkTo!(a.x + 2 + x, a.z + 3 + z)
      },
      [x, z] as const,
    )
    expect(going, `a way to ${x},${z}`).toBe(true)
    await expect
      .poll(async () => ((p) => Math.hypot(p.x - x - 0.5, p.z - z - 0.5))(await local(page)), { timeout: WAIT, message: `at ${x},${z}` })
      .toBeLessThan(0.8)
    await expect
      .poll(async () => ((p) => Math.hypot(p.x - p.tosha!.x, p.z - p.tosha!.z))(await local(page)), { timeout: WAIT, message: `Тоша by ${x},${z}` })
      .toBeLessThan(3)
    // (a cell she only passes through is hers while she does: a walk there is a walk to her, and ends where one hears her from)
    await rested(page)
    const inside = await page.evaluate(() => {
      const k = game.services.get('shop:counter').keeper()!.position
      return game.world.getBlock(Math.floor(k.x), 9, Math.floor(k.z))
    })
    expect(inside).toBe('air')
  }
  // the counter is where one talks to her
  expect(
    await page.evaluate(() => {
      const a = game.interiors.area('shop:room')
      const talk = game.registries
        .get('interactions')
        .all()
        .find((d) => d.id === 'shop:counter_talk') as unknown as { when(c: object): boolean }
      return [2, 3].map((z) => [4, 5, 6, 7].map((x) => talk.when({ x: a.x + 2 + x, z: a.z + 3 + z })))
    }),
  ).toEqual([Array(4).fill(false), Array(4).fill(true)])

  // --- the biggest shop
  await page.evaluate(() => {
    const shop = game.services.get('shop:counter')
    const p = [...game.entities.world.with('player', 'transform')][0]!
    for (let n = shop.next(); n; n = shop.next()) {
      game.services.get('economy:wallet').bells.value = n.bells
      for (const it of n.items) game.services.get('items:inventory').add(p, it.item, it.count, { quiet: true })
      if (shop.upgrade(p) !== 'ok') return
    }
  })
  expect(await page.evaluate(() => game.services.get('shop:counter').level())).toBe(5)
  // the shelves are laid out again on the next drawn frame, which a busy machine may take a while to get to
  await expect.poll(async () => (await places(page)).every((p) => p.got === p.want), { timeout: 30_000 }).toBe(true)
  await matches(page)
  await shot('level 5')

  // --- an island saved when the counter stood a row further and the island in the middle was one row deep
  await page.evaluate(async () => {
    const a = game.interiors.area('shop:room')
    for (const x of [4, 5, 6, 7]) {
      game.world.setBlock(a.x + 2 + x, 9, a.z + 3 + 2, 'shop:fixture')
      game.world.setBlock(a.x + 2 + x, 9, a.z + 3 + 3, 'air')
      game.world.setBlock(a.x + 2 + x, 9, a.z + 3 + 6, 'air')
    }
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    Object.assign(p, { x: a.x + 2 + 5.5, z: a.z + 3 + 6.5 })
    await game.sessions.save()
    await game.sessions.load(game.sessions.session.slot)
  })
  await settled(page, SHOP)
  const rows = await page.evaluate(() => {
    const a = game.interiors.area('shop:room')
    return [2, 3, 4, 5, 6, 7].map((z) => [4, 5, 6, 7].map((x) => game.world.getBlock(a.x + 2 + x, 9, a.z + 3 + z) === 'shop:fixture'))
  })
  expect(rows).toEqual([false, true, false, true, true, false].map((b) => Array(4).fill(b)))
  const stands = await local(page)
  expect(Math.floor(stands.x)).toBe(6)
  expect(Math.floor(stands.z)).toBe(8)
  await matches(page)

  // --- out by the door
  await page.evaluate(() => {
    const a = game.interiors.area('shop:room')
    return game.services.get('player:control').walkTo!(a.x + 2 + 6, a.z + 3 + 9)
  })
  await settled(page, null)
})
