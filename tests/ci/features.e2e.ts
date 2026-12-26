/**
 * The island's features as a player meets them (GitHub only, HEY-172): into the museum by its door
 * and out, a chapter of a neighbour's story (a talk with a choice, the deed, the reward), a community
 * project's sign and a gift to it, a treasure dug up, a bottle opened on the shore, a balloon's gift
 * claimed in the phone after it drifted off, and a trip to an islet and back — with what each shows
 * the player, and no errors on the way.
 *
 * The player walks (as a click walks them) and acts with the use key on the cell in front. What a test
 * can't do by input in reasonable time is done through the game's own services, as the day would do it:
 * what the story's deed asks for is put in the pockets, the morning's bottle and balloon are sent
 * (`?test` keeps the days quiet), the balloon is moved to the island's edge, and Ося's boat window opens
 * without the lighthouse's third chapter that she waits for.
 */
import { expect, type Page, type TestInfo } from '@playwright/test'
import { offline } from '../e2e/offline'
import { gameUrl, seen, settled, skipLesson, test, WAIT, type G } from '../e2e/walk'

type Ent = {
  transform: { x: number; y: number; z: number; rotY: number }
  blocker?: { w: number; d: number }
  balloon?: { recordId: string }
  treasureSpot?: { locationId: string }
  projectProp?: { project: string; part: string }
  villager?: { id: string }
}
type Item = { id: string; count?: number; item?: string }
interface Services {
  'player:control': { walkTo(x: number, z: number): boolean; readonly walking: boolean }
  'items:inventory': {
    add(actor: Ent, id: string, n: number, o?: object): number
    count(actor: Ent, id: string): number
    held(actor: Ent): string | null
    of(actor: Ent): { slots: Array<{ id: string; count: number } | null> } | undefined
  }
  'economy:wallet': { bells: { value: number } }
  'scenes:play': { current: { value: string | null } }
  'villagers:bond': { get(id: string): object | null; body(id: string): Ent | undefined; invite(id: string): boolean }
  'crafting:book': { knows(id: string): boolean }
  'treasure:service': { isDiscovered(id: string): boolean; locations(): Array<{ id: string; bells: number }> }
  'bottles:service': { washUp(): { recipeId: string; x: number; z: number } | null }
  'balloons:service': {
    spawn(): { id: string; itemId: string; count: number } | null
    recoverable(): Array<{ id: string }>
  }
}
type Game = Omit<G, 'entities' | 'ui' | 'registries' | 'interiors'> & {
  interiors: { current: string | null; area(id: string): { x: number; z: number; w: number; d: number } }
  services: { get<K extends keyof Services>(id: K): Services[K] }
  entities: { world: { with(...c: string[]): Iterable<Ent> } }
  walk: { stand(x: number, z: number): number | null }
  interactions: { find(ctx: object): { id: string } | null }
  commands: { all(): Array<{ name: string; run(args: string[], ctx: object): unknown }> }
  ui: { close(): void; open(id: string): void; openId: { value: string | null }; notices: { value: ReadonlyArray<{ text: string }> } }
  registries: { get(name: string): { all(): Array<Record<string, unknown>>; has(id: string): boolean; tagged(tag: string): Array<{ id: string }> } }
}
declare const game: Game
test.setTimeout(900_000)

const MUSEUM = 'museum:hall'
const CAVES = 'expeditions:caves'
type Cell = { x: number; z: number }

/** What a console command says (the game's own summary of a plugin's state), without typing it. */
const said = (page: Page, name: string) =>
  page.evaluate(
    async (n) =>
      String(
        await game.commands
          .all()
          .find((c) => c.name === n)!
          .run([], {}),
      ),
    name,
  )
const notices = (page: Page) => page.evaluate(() => game.ui.notices.value.map((n) => n.text))
/** Keep every toast the screen shows: one stays a few seconds, and a slow frame can take as long. */
const keepToasts = (page: Page) =>
  page.evaluate(() => {
    const kept: string[] = []
    ;(window as unknown as { toasts: string[] }).toasts = kept
    const take = (n: Node) => {
      if (!(n instanceof HTMLElement)) return
      for (const el of n.matches('.cl-toast') ? [n] : n.querySelectorAll<HTMLElement>('.cl-toast')) kept.push(el.textContent ?? '')
    }
    new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach(take))).observe(document.body, { childList: true, subtree: true })
  })
/** A toast with these words was shown since `keepToasts`. */
const toasted = (page: Page, words: string) =>
  expect
    .poll(() => page.evaluate((w) => (window as unknown as { toasts: string[] }).toasts.some((x) => x.includes(w)), words), {
      message: `a toast with «${words}»`,
      timeout: WAIT,
    })
    .toBe(true)
const holding = (page: Page) =>
  page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    return game.services.get('items:inventory').held(p)
  })

/**
 * Walk (as a click walks) to a cell beside `target`, face it and press the use key until `done` — a press
 * long ago that changed nothing is tried again (a frame takes long on a software GPU).
 */
async function useAt(page: Page, target: Cell, done: () => Promise<boolean>, what: string): Promise<void> {
  const to = await page.evaluate((c) => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    const control = game.services.get('player:control')
    const beside = [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]
      .map(([dx, dz]) => ({ x: c.x + dx!, z: c.z + dz!, dx: dx!, dz: dz! }))
      .filter((n) => game.walk.stand(n.x, n.z) !== null)
      .sort((a, b) => Math.hypot(a.x + 0.5 - p.x, a.z + 0.5 - p.z) - Math.hypot(b.x + 0.5 - p.x, b.z + 0.5 - p.z))
    // already there
    const here = beside.find((n) => n.x === Math.floor(p.x) && n.z === Math.floor(p.z))
    if (here) return { x: here.x, z: here.z }
    // a walk across the island takes minutes on a software GPU: the player is put a few cells off, and walks up
    for (const n of beside)
      for (const k of [3, 2, 1]) {
        const from = { x: n.x + n.dx * k, z: n.z + n.dz * k }
        const y = game.walk.stand(from.x, from.z)
        if (y === null) continue
        Object.assign(p, { x: from.x + 0.5, y, z: from.z + 0.5 })
        if (control.walkTo(n.x, n.z)) return { x: n.x, z: n.z }
      }
    const n = beside[0]
    if (!n) return null
    Object.assign(p, { x: n.x + 0.5, y: game.walk.stand(n.x, n.z)!, z: n.z + 0.5 })
    return { x: n.x, z: n.z }
  }, target)
  expect(to, `a way to ${what}`).not.toBeNull()
  await page.waitForFunction(() => !game.services.get('player:control').walking, null, { timeout: WAIT })
  const stands = await page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    return { x: Math.floor(p.x), z: Math.floor(p.z) }
  })
  expect(stands, `beside ${JSON.stringify(target)} for ${what}`).toEqual(to)
  await page.evaluate((c) => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    p.rotY = Math.atan2(c.x + 0.5 - p.x, c.z + 0.5 - p.z)
  }, target)
  await seen(page)
  for (let i = 0; i < 12 && !(await done()); i++) {
    await page.keyboard.press('KeyE')
    await expect
      .poll(done, { timeout: 5000 })
      .toBe(true)
      .catch(() => undefined)
  }
  expect(await done(), what).toBe(true)
}

/** Go through a scene as a player does: on to the next line, the first answer to a question. Returns the answers chosen. */
async function playScene(page: Page): Promise<string[]> {
  const playing = () => page.evaluate(() => game.services.get('scenes:play').current.value !== null)
  await expect.poll(playing, { timeout: WAIT }).toBe(true)
  const chosen: string[] = []
  let missed = ''
  // a talk is a dozen lines, and each takes a few slow frames to come up
  const until = Date.now() + 4 * WAIT
  const lines = new Set<string>()
  while ((await playing()) && Date.now() < until) {
    const typing = page.locator('.cl-scene .cl-dialogue[data-typing]')
    if (await typing.count()) {
      await typing
        .first()
        .dispatchEvent('click', undefined, { timeout: 2000 })
        .catch(() => undefined)
      continue
    }
    const answers = page.locator('.cl-scene .cl-choices .cl-btn')
    const n = await answers.count()
    lines.add(
      (
        await page
          .locator('.cl-scene .cl-dialogue')
          .first()
          .innerText({ timeout: 2000 })
          .catch(() => '')
      ).slice(0, 40),
    )
    if (!n) {
      await page.waitForTimeout(200)
      continue
    }
    // on to the next line with the use key, as a player does; an answer by its button. A frame takes long on a
    // software GPU, so a click waiting for the button to stand still times out: the click is sent to it instead
    if (n === 1) {
      await page.keyboard.press('KeyE')
      await page.waitForTimeout(300)
      continue
    }
    const first = await answers
      .first()
      .innerText({ timeout: 2000 })
      .catch(() => '')
    const sent = await answers
      .first()
      .dispatchEvent('click', undefined, { timeout: 5000 })
      .then(
        () => true,
        (e: Error) => ((missed = e.message.split('\n').slice(0, 12).join(' | ')), false),
      )
    if (sent) {
      chosen.push(first)
      await page.waitForTimeout(300)
    }
  }
  // where it stopped, when it does not end: the line shown, a task's hint, the window over it
  const stuck = await page.evaluate(() => ({
    scene: game.services.get('scenes:play').current.value,
    line: document.querySelector<HTMLElement>('.cl-scene')?.innerText ?? null,
    hint: document.querySelector<HTMLElement>('.cl-scene-hint')?.innerText ?? null,
    window: game.ui.openId.value,
  }))
  expect(await playing(), `the scene ends: ${JSON.stringify(stuck)}; last missed click: ${missed}; lines seen: ${lines.size}`).toBe(false)
  return chosen
}

/** In a talk with a neighbour, pick the answer that matches (going through what they say first). */
async function choose(page: Page, label: RegExp | string): Promise<void> {
  const until = Date.now() + WAIT
  while (Date.now() < until) {
    const typing = page.locator('.cl-dialogue[data-typing]')
    if (await typing.count()) {
      await typing
        .first()
        .dispatchEvent('click', undefined, { timeout: 2000 })
        .catch(() => undefined)
      continue
    }
    const wanted = page.locator('.cl-choices .cl-btn', { hasText: label })
    if (await wanted.count()) {
      await wanted.first().click({ timeout: WAIT })
      return
    }
    // a question of the day first: any answer
    const any = page.locator('.cl-choices .cl-btn')
    if (await any.count())
      await any
        .first()
        .click({ timeout: 2000 })
        .catch(() => undefined)
    else await page.waitForTimeout(200)
  }
  throw new Error(`no answer "${label}" in the talk`)
}

/**
 * A new island for one walk (each feature has its own: a slow runner gets the whole time limit for it, and
 * one that fails does not hide the others). Returns a picture of a step, a check that a step left no errors,
 * and the wallet and the pockets.
 */
async function island(page: Page, info: TestInfo, errors: string[]) {
  const shot = async (name: string) => info.attach(name, { body: await page.screenshot(), contentType: 'image/png' })
  /** After each step: what it showed was seen, and the browser said nothing wrong. */
  const clean = (step: string) => expect(errors, `errors by ${step}`).toEqual([])

  await offline(page)
  await page.addInitScript(() => localStorage.setItem('cl-settings', JSON.stringify({ quality: 'low' })))
  await page.goto(gameUrl())
  await page.waitForFunction(() => typeof game !== 'undefined' && !!game.sessions, null, { timeout: 180_000 })
  await page.evaluate(() => game.title.create({ name: 'Всё сразу', player: 'Тест', seed: 7, intro: false }))
  await settled(page, null)
  await page.evaluate(() => game.devConsole.execute('time 10:00'))
  await skipLesson(page)
  await keepToasts(page)
  // the neighbours stand where they are: one walks up to them
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
  clean('the start')
  const wallet = () => page.evaluate(() => game.services.get('economy:wallet').bells.value)
  const owned = (id: string) =>
    page.evaluate((i) => {
      const p = [...game.entities.world.with('player', 'transform')][0]!
      return game.services.get('items:inventory').count(p, i)
    }, id)
  return { shot, clean, wallet, owned }
}

test("the museum: in by its door, out by the hall's door", async ({ page, errors }, info) => {
  const { shot, clean } = await island(page, info, errors)

  // --- the museum: in by its door, out by the hall's door ------------------------------------------
  const front = await page.evaluate(() => {
    const m = [...game.entities.world.with('museum', 'transform', 'blocker')][0]!
    // the middle of the row by the door (the building's +z side)
    return { x: Math.floor(m.transform.x), z: Math.floor(m.transform.z + m.blocker!.d / 2) - 1 }
  })
  const label = await page.evaluate(
    () =>
      (
        game.registries
          .get('interactions')
          .all()
          .find((d) => d.id === 'museum:enter') as { label: string }
      ).label,
  )
  expect(label).toBe('Зайти в музей')
  await useAt(page, front, () => page.evaluate(() => game.interiors.current === 'museum:hall'), 'into the museum')
  await settled(page, MUSEUM)
  expect(await page.evaluate(() => !!game.renderer.scene.getObjectByName('room-shell'))).toBe(true)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(false)
  await shot('museum')
  const door = await page.evaluate(() => {
    const rows = game.registries
      .get('museum:layouts')
      .all()
      .find((l) => l.id === 'museum:hall')!.rows as string[]
    const z = rows.findIndex((r) => r.includes('D'))
    const a = game.interiors.area('museum:hall')
    return { x: a.x + rows[z]!.indexOf('D'), z: a.z + z }
  })
  expect(await page.evaluate((d) => game.services.get('player:control').walkTo(d.x, d.z), door)).toBe(true)
  await settled(page, null)
  const outside = await page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!.transform
    return { x: p.x, z: p.z, onIsland: game.world.onIsland }
  })
  expect(outside.onIsland).toBe(true)
  // out where one went in
  expect(Math.hypot(outside.x - front.x - 0.5, outside.z - front.z - 1.5)).toBeLessThan(4)
  clean('the museum')
})

test("a chapter of a neighbour's story: the talk and its question, the deed, the reward", async ({ page, errors }, info) => {
  const { shot, clean, wallet, owned } = await island(page, info, errors)

  // --- a neighbour's story: the talk and its question, the deed, the reward ---------------------------
  // the neighbours stand still while one is walked up to: a slow browser gives them time to wander off to
  // where nobody can stand beside them (a doorway, the water's edge)
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', false))).toBe(true)
  const story = await page.evaluate(() => {
    const bond = game.services.get('villagers:bond')
    const arcs = (game.registries.get('stories:arcs').all() as Array<{ id: string; villager: string; order: number }>).sort((a, b) => a.order - b.order)
    const reachable = (id: string) => {
      const t = bond.body(id)?.transform
      if (!t) return false
      const x = Math.floor(t.x)
      const z = Math.floor(t.z)
      return (
        game.walk.stand(x, z + 1) !== null || game.walk.stand(x, z - 1) !== null || game.walk.stand(x + 1, z) !== null || game.walk.stand(x - 1, z) !== null
      )
    }
    let arc = arcs.find((a) => bond.get(a.villager) && reachable(a.villager))
    if (!arc) {
      // nobody with a story stands where one can step up to them (in a doorway, by the water): the first
      // of them who lives here, or moves in now, is stood on open ground near the player
      arc = arcs.find((a) => bond.get(a.villager)) ?? arcs.find((a) => bond.invite(a.villager))
      const body = arc && bond.body(arc.villager)
      const p = [...game.entities.world.with('player', 'transform')][0]!.transform
      const open = (x: number, z: number) =>
        [
          [0, 0],
          [0, 1],
          [0, -1],
          [1, 0],
          [-1, 0],
        ].every(([dx, dz]) => game.walk.stand(x + dx!, z + dz!) !== null)
      let spot: Cell | null = null
      for (let r = 3; r < 20 && !spot; r++)
        for (let dz = -r; dz <= r && !spot; dz++)
          for (let dx = -r; dx <= r && !spot; dx++) {
            const x = Math.floor(p.x) + dx
            const z = Math.floor(p.z) + dz
            if (open(x, z)) spot = { x, z }
          }
      if (!body || !spot) return null
      Object.assign(body.transform, { x: spot.x + 0.5, y: game.walk.stand(spot.x, spot.z)!, z: spot.z + 0.5 })
    }
    if (!arc) return null
    type Way = { do: string; item?: string; count: number; minHearts?: number; hand: string }
    type Chapter = { arc: string; order: number; title: string; task: { title: string; ways: Way[] }; reward: { bells?: number; items?: Item[] } }
    const ch = (game.registries.get('stories:chapters').all() as unknown as Chapter[]).filter((c) => c.arc === arc.id).sort((a, b) => a.order - b.order)[0]!
    const way = ch.task.ways.find((w) => w.do === 'bring' && !w.minHearts)!
    // what is asked for may be a kind of thing (`#collection:fish_pond`): the first item of that kind will do
    const things = game.registries.get('items')
    const item = way.item!.startsWith('#') ? things.tagged(way.item!)[0]!.id : way.item!
    const t = bond.body(arc.villager)!.transform
    return { arc: arc.id, at: { x: Math.floor(t.x), z: Math.floor(t.z) }, title: ch.title, task: ch.task.title, way: { ...way, item }, reward: ch.reward }
  })
  expect(story, 'a neighbour with a story on the island').not.toBeNull()
  const s = story!
  const talk = () => page.evaluate(() => game.ui.openId.value === 'villagers:talk')
  await useAt(page, s.at, talk, 'a talk with the neighbour')
  await choose(page, `📖 ${s.title}`)
  const answered = await playScene(page)
  expect(answered, 'a question was asked and answered').toHaveLength(1)
  const storyLine = () => said(page, 'stories').then((t) => t.split('\n').find((l) => l.startsWith(s.arc))!)
  await expect.poll(storyLine).toContain(`0/3 · ${s.task}`)
  expect((await notices(page)).some((n) => n.endsWith(s.task))).toBe(true)
  await shot('story task')

  // the deed: what was asked for, in the pockets (chopping it by hand is a walk of its own)
  const before = await wallet()
  const rewardItem = s.reward.items?.[0]?.item
  const hadReward = rewardItem ? await owned(rewardItem) : 0
  await page.evaluate((w) => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    game.services.get('items:inventory').add(p, w.item!, w.count, { quiet: true })
  }, s.way)
  await useAt(page, s.at, talk, 'back to the neighbour')
  await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', true))
  await choose(page, `📖 ${s.way.hand}`)
  await playScene(page)
  await expect.poll(storyLine).toMatch(/ 1\/3 /)
  expect(await owned(s.way.item!), 'what was brought was given').toBe(0)
  expect(await wallet()).toBe(before + (s.reward.bells ?? 0))
  if (rewardItem) expect(await owned(rewardItem)).toBe(hadReward + 1)
  await expect.poll(() => notices(page)).toContain(`Глава пройдена: «${s.title}»`)
  await page.evaluate(() => game.ui.close())
  expect(await page.evaluate(() => game.scheduler.setEnabled('villagers:brains', true))).toBe(true)
  clean('the story')
})

test("a project's sign, a treasure dug up, a bottle opened and a balloon's gift", async ({ page, errors }, info) => {
  const { shot, clean, wallet, owned } = await island(page, info, errors)

  // --- a community project: its sign, and a gift to its stage -----------------------------------------
  const project = await page.evaluate(() => {
    const sign = [...game.entities.world.with('projectProp', 'transform')].find((e) => e.projectProp!.part === 'sign')
    if (!sign) return null
    type Accept = { do: string; item?: string; per: number }
    type Stage = { project: string; order: number; accepts: Accept[] }
    const stage = (game.registries.get('projects:stages').all() as unknown as Stage[])
      .filter((x) => x.project === sign.projectProp!.project)
      .sort((a, b) => a.order - b.order)[0]!
    const accept = stage.accepts.find((a) => a.do === 'item' && !a.item!.startsWith('#'))!
    return { at: { x: Math.floor(sign.transform.x), z: Math.floor(sign.transform.z) }, item: accept.item!, per: accept.per }
  })
  expect(project, 'a project sign on the island').not.toBeNull()
  const pr = project!
  await page.evaluate((p) => {
    const me = [...game.entities.world.with('player', 'transform')][0]!
    game.services.get('items:inventory').add(me, p.item, p.per * 2, { quiet: true })
  }, pr)
  const had = await owned(pr.item)
  // the sign may stand where something else is in reach too (Ося's pier): then the game asks what to do
  await useAt(page, pr.at, () => page.evaluate(() => /^(projects:project|player:choice)$/.test(game.ui.openId.value ?? '')), 'the project sign')
  if (await page.evaluate(() => game.ui.openId.value === 'player:choice'))
    await page.getByRole('button', { name: 'Общий проект', exact: true }).dispatchEvent('click')
  await expect.poll(() => page.evaluate(() => game.ui.openId.value), { timeout: WAIT }).toBe('projects:project')
  const bar = page.locator('[role="progressbar"]')
  await expect(bar).toHaveAttribute('aria-valuenow', '0')
  await page
    .locator('.cl-btn:not([disabled])', { hasText: /^Внести/ })
    .first()
    .click({ timeout: WAIT })
  await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(0)
  expect(await owned(pr.item)).toBeLessThan(had)
  await shot('project')
  await page.evaluate(() => game.ui.close())
  clean('the project')

  // --- a treasure: the nearest marker, dug up with the shovel ----------------------------------------
  const treasure = await page.evaluate(() => {
    const p = [...game.entities.world.with('player', 'transform')][0]!
    const spots = [...game.entities.world.with('treasureSpot', 'transform')]
    const near = spots.sort(
      (a, b) =>
        Math.hypot(a.transform.x - p.transform.x, a.transform.z - p.transform.z) - Math.hypot(b.transform.x - p.transform.x, b.transform.z - p.transform.z),
    )[0]
    // the shovel's key: the tools in the pockets' order, as the dock shows them
    const inv = game.services.get('items:inventory').of(p)!
    const tagged = (id: string) =>
      (
        (game.registries
          .get('items')
          .all()
          .find((i) => i.id === id)?.tags as string[] | undefined) ?? []
      ).includes('core:tools')
    const tools = inv.slots.filter((s) => s && tagged(s.id)).map((s) => s!.id)
    if (!near) return null
    return {
      id: near.treasureSpot!.locationId,
      bells:
        game.services
          .get('treasure:service')
          .locations()
          .find((l) => l.id === near.treasureSpot!.locationId)?.bells ?? 0,
      at: { x: Math.floor(near.transform.x), z: Math.floor(near.transform.z) },
      key: tools.indexOf('core:shovel') + 1,
    }
  })
  expect(treasure, 'a treasure marker on the island').not.toBeNull()
  const tr = treasure!
  expect(tr.key).toBeGreaterThan(0)
  await page.keyboard.press(`Digit${tr.key}`)
  await expect.poll(() => holding(page)).toBe('core:shovel')
  const bells = await wallet()
  await useAt(page, tr.at, () => page.evaluate((id) => game.services.get('treasure:service').isDiscovered(id), tr.id), 'digging the treasure')
  await toasted(page, 'Найден клад')
  expect(tr.bells, 'the treasure holds money').toBeGreaterThan(0)
  expect(await wallet()).toBe(bells + tr.bells)
  expect(await page.evaluate((id) => [...game.entities.world.with('treasureSpot')].some((e) => e.treasureSpot!.locationId === id), tr.id)).toBe(false)
  await shot('treasure')
  // hands empty again
  await page.keyboard.press(`Digit${tr.key}`)
  await expect.poll(() => holding(page)).toBeNull()
  clean('the treasure')

  // --- a bottle on the shore: walked up to and opened -----------------------------------------------
  const bottle = await page.evaluate(() => game.services.get('bottles:service').washUp())
  expect(bottle, 'a bottle with a recipe not known yet').not.toBeNull()
  const b = bottle!
  expect(await page.evaluate((id) => game.services.get('crafting:book').knows(id), b.recipeId)).toBe(false)
  // (what the project and the treasure above have said is not the bottle's word)
  const said = await notices(page)
  await useAt(page, b, () => page.evaluate((id) => game.services.get('crafting:book').knows(id), b.recipeId), 'opening the bottle')
  // its note, signed («…»), or that a recipe was learnt
  await expect
    .poll(async () => (await notices(page)).filter((n) => !said.includes(n)).some((n) => n.includes('«') || n.includes('рецепт')), {
      message: 'the bottle says what was in it',
    })
    .toBe(true)
  expect(await page.evaluate(() => [...game.entities.world.with('recipeBottle')].length)).toBe(0)
  clean('the bottle')

  // --- a balloon: it drifts off the island, its gift waits in the phone -------------------------------
  const balloon = await page.evaluate(() => game.services.get('balloons:service').spawn())
  expect(balloon, 'a balloon with a gift').not.toBeNull()
  const bl = balloon!
  await toasted(page, 'воздушный шарик')
  // past the island's edge (it drifts there by itself in a minute or so)
  await page.evaluate((id) => {
    const e = [...game.entities.world.with('balloon', 'transform')].find((x) => x.balloon!.recordId === id)!
    e.transform.x = 0.5
  }, bl.id)
  await expect.poll(() => page.evaluate(() => game.services.get('balloons:service').recoverable().length)).toBe(1)
  const gifts = await owned(bl.itemId)
  await page.evaluate(() => game.ui.close())
  await page.keyboard.press('KeyQ')
  await expect(page.locator('.cl-phone')).toBeVisible({ timeout: WAIT })
  await page.locator('.cl-phone-app', { hasText: 'Подарки шариков' }).click({ timeout: WAIT })
  await shot('balloon gifts in the phone')
  await page.getByRole('button', { name: 'Забрать', exact: true }).click({ timeout: WAIT })
  await expect.poll(() => owned(bl.itemId)).toBe(gifts + bl.count)
  await toasted(page, 'Подарок:')
  expect(await page.evaluate(() => game.services.get('balloons:service').recoverable().length)).toBe(0)
  await page.evaluate(() => game.ui.close())
  clean('the balloon')
})

test("an islet: Ося's boat there, a note read, home from the pier", async ({ page, errors }, info) => {
  const { shot, clean } = await island(page, info, errors)

  // --- an islet: Ося's boat there, a note of Нора's read, home from the pier ------------------------
  const islet = await page.evaluate(
    () =>
      game.registries
        .get('expeditions:places')
        .all()
        .find((p) => p.id === 'expeditions:caves')!.name as string,
  )
  await page.evaluate(() => game.ui.open('expeditions:boat'))
  const tile = page.locator('.cl-tile', { hasText: islet })
  await expect(tile).toBeVisible({ timeout: WAIT })
  await tile.focus()
  await page.getByRole('button', { name: 'Поплыть', exact: true }).click({ timeout: WAIT })
  // Ося says where we are (the first time)
  await playScene(page)
  await settled(page, CAVES)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(false)
  await shot('islet')
  const note = await page.evaluate(() => {
    const a = game.interiors.area('expeditions:caves')
    const actor = [...game.entities.world.with('player', 'transform')][0]!
    const p = actor.transform
    let best: Cell | null = null
    for (let z = a.z; z < a.z + a.d; z++)
      for (let x = a.x; x < a.x + a.w; x++) {
        const def = game.interactions.find({ actor, x, y: 0, z, block: 'core:air', entities: [], held: null, via: 'key' })
        if (def?.id !== 'expeditions:read') continue
        if (!best || Math.hypot(x - p.x, z - p.z) < Math.hypot(best.x - p.x, best.z - p.z)) best = { x, z }
      }
    return best
  })
  expect(note, "a note of Нора's on the islet").not.toBeNull()
  const notesRead = () => said(page, 'expedition').then((t) => Number(/заметки (\d+)/.exec(t.split('\n').find((l) => l.includes(islet))!)![1]))
  expect(await notesRead()).toBe(0)
  await useAt(page, note!, () => page.evaluate(() => game.ui.openId.value === 'expeditions:note'), "reading Нора's note")
  expect(await notesRead()).toBe(1)
  await shot('note')
  await page.evaluate(() => game.ui.close())
  const dock = await page.evaluate(() => {
    const mark = game.registries
      .get('minimap:marks')
      .all()
      .find((m) => m.id === 'expeditions:dock') as unknown as { places(): Cell[] }
    const at = mark.places()[0]!
    return { x: Math.floor(at.x), z: Math.floor(at.z) }
  })
  await useAt(page, dock, () => page.evaluate(() => game.interiors.current === null), 'home from the pier')
  await settled(page, null)
  expect(await page.evaluate(() => game.world.onIsland)).toBe(true)
  clean('the islet')
})
