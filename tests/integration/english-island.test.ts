/**
 * The game in English: what a player reads on a real island with the real content, both when the island was started
 * in English and when the language was changed in the settings while playing (they only change the locale: nothing
 * is loaded again). The scan of the sources (tests/architecture/i18n-coverage.test.ts) sees that a text has its
 * English; that the English is what is shown is seen here.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ComponentChildren, VNode } from 'preact'
import type { GamePlugin } from '../../src/engine/Game'
import { headless, type HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import { setLocale, t, type Locale } from '../../src/engine/i18n/i18n'
import { finishKey } from '../../src/plugins/decor/finishes'
import { mount, said, walk } from '../helpers/component'

const plugins = Object.values(import.meta.glob<{ default: GamePlugin }>('../../src/plugins/*/index.{ts,tsx}', { eager: true })).map((m) => m.default)
const contentFiles = import.meta.glob<string>('../../content/**/*.json5', { eager: true, query: '?raw', import: 'default' })
const configFiles = import.meta.glob<string>('../../config/*.json5', { eager: true, query: '?raw', import: 'default' })

const RU = /[а-яё]/i
const russian = (list: Iterable<string>) => [...list].filter((s) => RU.test(s))
/** Russian on the screen although its English is in a dictionary: somebody forgot `t()`. */
const skipped = (list: Iterable<string>) => russian(list).filter((s) => !RU.test(t(s)))

// eslint-disable-next-line typescript/no-explicit-any -- plugins' services and components, called as the game calls them
type Loose = any
type Named = { id: string; name: string; description?: string }

beforeAll(() => {
  // the island's calendar is the real one: the tests live on one fixed day, whenever they are run
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 5, 1, 12))
})
afterAll(() => void vi.useRealTimers())

async function island(lang: Locale): Promise<HeadlessGame> {
  setLocale(lang)
  const game = await headless({ plugins, contentFiles, configFiles, island: { seed: 7 } })
  game.tick(20)
  return game
}
const registry = (g: HeadlessGame, name: string) => g.registries.get(name as never) as Loose
const service = (g: HeadlessGame, name: string) => g.services.get(name as never) as Loose
const player = (g: HeadlessGame) => g.entities.world.entities.find((e) => e.player)!
const windowsOf = (g: HeadlessGame) => [
  ...((g.ui as Loose).windows.value as Map<string, { id: string; title: string; component: () => ComponentChildren }>).values(),
]
const windowOf = (g: HeadlessGame, id: string) => windowsOf(g).find((w) => w.id === id)!
const item = (g: HeadlessGame, id: string) => t(registry(g, 'items').get(id).name)
/** The one component a window draws, with its state kept between drawings. */
const drawn = (g: HeadlessGame, id: string) => {
  const v = windowOf(g, id).component() as VNode<Loose>
  return mount(v.type as (p: object) => ComponentChildren, v.props)
}
/** Choose what a dialogue offers, by its label. */
const choose = (tree: ComponentChildren, label: string | RegExp) => {
  for (const v of walk(tree))
    for (const c of (v.props.items as Array<[string, () => void]> | undefined) ?? [])
      if (Array.isArray(c) && (typeof label === 'string' ? c[0] === label : label.test(c[0]))) return c[1]()
  throw new Error(`nothing to choose: ${label}`)
}

describe.each<[string, Locale]>([
  ['started in English', 'en'],
  ['started in Russian, the language changed while playing', 'ru'],
])('an island %s', (_, lang) => {
  let g: HeadlessGame
  beforeAll(async () => void (g = await island(lang)), 60_000)
  beforeEach(() => setLocale('en'))

  it('every thing has its English name and description', () => {
    const all = registry(g, 'items').all() as Named[]
    expect(all.length).toBeGreaterThan(15_000)
    const bad = all.filter((i) => RU.test(t(i.name)) || RU.test(t(i.description ?? '')))
    expect(bad.map((i) => `${i.id}: ${t(i.name)}. ${t(i.description ?? '')}`).slice(0, 20)).toEqual([])
  })

  it('a name made of parts is said the English way, and the Russian way again after switching back', () => {
    const ids = [
      'decor:bench_mint',
      'decor:bench_mint_rare_stars',
      'garden:tulip_red',
      'garden:seeds_tulip',
      'crafting:card_bonfire',
      'kitchen:fish_soup',
      'farm:seeds_carrot',
    ]
    const names = () => ids.map((id) => item(g, id))
    expect(names()).toEqual(['Bench (mint)', '✦ Bench (mint) with stars', 'Red tulip', 'Seeds: tulip', 'Recipe: Campfire', 'Fish soup', 'Seeds: carrot'])
    setLocale('ru')
    expect(names()).toEqual([
      'Скамейка (мятная)',
      '✦ Скамейка (мятная) в звёздочку',
      'Тюльпан, красный',
      'Семена: тюльпан',
      'Рецепт: Костёр',
      'Уха',
      'Семена: морковь',
    ])
  })

  it('a piece of furniture and its finishes have the same English name everywhere: the thing, the piece, the workbench', () => {
    expect(['decor:casket_natural', 'decor:table_blue_blue', 'decor:table_blue_walnut'].map((id) => item(g, id))).toEqual([
      'Casket (oak · brass)', // (the quests ask for a casket)
      'Table (blue paint)',
      'Table (blue paint · walnut)',
    ])
    const keyed = [
      ...(registry(g, 'decor:pieces').all() as Loose[]).filter((p) => p.parts).map((p) => [`dc.${p.id}`, p.name]),
      ...(registry(g, 'decor:finishes').all() as Loose[]).map((f) => [finishKey(f), f.name]),
    ].filter(([key]) => t(key!) !== key)
    expect(keyed.length).toBeGreaterThan(30)
    expect(keyed.filter(([key, name]) => t(name!) !== t(key!)).map(([key, name]) => `${key}: ${t(key!)}, but ${name}: ${t(name!)}`)).toEqual([])
  })

  it('every window has its English title', () => {
    const titles = windowsOf(g)
      .filter((w) => w.id !== 'editor:main') // the author's tool
      .map((w) => `${w.id}: ${g.ui.titleOf(w)}`)
    expect(titles.length).toBeGreaterThan(30)
    expect(russian(titles)).toEqual([])
    expect(titles.filter((s) => /: [\w-]+\.[\w.-]+$/.test(s))).toEqual([]) // (nor is a key shown for a title)
  })

  it('the titles are Russian again after switching back', () => {
    setLocale('ru')
    expect(
      windowsOf(g)
        .map((w) => `${w.id}: ${g.ui.titleOf(w)}`)
        .filter((s) => !RU.test(s)),
    ).toEqual([])
  })

  it('the marks of the map, the rooms and the apps of the phone have their English names', () => {
    const marks = registry(g, 'minimap:marks').all() as Array<{ label?: string }>
    const rooms = [...(g.transit as Loose).rooms.values()] as Named[]
    const apps = registry(g, 'phone:apps').all() as Named[]
    expect(rooms.length).toBeGreaterThan(20)
    expect(russian([...marks.map((m) => t(m.label ?? '')), ...rooms.map((r) => t(r.name)), ...skipped(apps.map((a) => t(a.name)))])).toEqual([])
    setLocale('ru')
    expect([...marks.map((m) => t(m.label ?? 'я')), ...rooms.map((r) => t(r.name))].filter((s) => !RU.test(s))).toEqual([])
  })

  it('the map names the buildings in English, also those of an island saved with their names in Russian', () => {
    // up to 0.89 a building kept its name as it was translated on the day it was built
    for (const e of g.entities.world.entities as Loose[]) if (e.office) e.name = 'Администрация острова'
    const { maps } = (windowOf(g, 'minimap:full').component() as VNode<Loose>).props
    const { fogOf } = maps
    maps.fogOf = (...of: unknown[]) => Object.assign(fogOf.apply(maps, of), { open: true }) // (a new island is all in fog)
    const labels = (maps.look(true).pins as Array<{ label: string }>).map((p) => p.label)
    expect(labels).toEqual(expect.arrayContaining(['Island office', 'Museum', 'My house']))
    expect(labels.some((l) => l.endsWith('’s house'))).toBe(true)
    expect(russian(labels)).toEqual([])
  })

  it('the actions of the keys have their English names (the settings list them)', () => {
    const labels = g.input
      .list()
      .map((a) => a.label)
      .filter((l) => l !== undefined)
    expect(labels.length).toBeGreaterThan(15)
    expect(russian(labels.map((l) => t(l)))).toEqual([])
    setLocale('ru')
    expect(labels.map((l) => t(l)).filter((s) => !RU.test(s))).toEqual([])
  })

  it('what can be done somewhere is said in English wherever there is English for it, and in Russian after switching back', () => {
    const defs = g.interactionDefs.all().filter((d) => typeof d.label === 'string')
    const shown = () => defs.map((d) => g.interactions.label(d, {} as never))
    expect(skipped(shown())).toEqual([])
    const label = (id: string) => g.interactions.label(g.interactionDefs.get(id)!, {} as never)
    expect(['quests:board', 'crafting:learn', 'crafting:bench_take', 'shop:talk', 'shop:counter_talk', 'economy:sell', 'treasure:dig'].map(label)).toEqual([
      'Island board',
      'Learn the recipe',
      'Take the workbench',
      'Go into the shop',
      'Talk to Tosha',
      'Sell',
      'Dig up the treasure',
    ])
    // a label worked out on the spot
    const climb = () => g.interactions.label(g.interactionDefs.get('ladder:climb')!, { actor: player(g), x: 0, z: 0 } as never)
    expect(climb()).toBe('Go down')
    setLocale('ru')
    expect(climb()).toBe('Спуститься')
    expect(shown().filter((s) => !RU.test(s))).toEqual([])
  })
})

describe('an English player reads', () => {
  let g: HeadlessGame
  beforeAll(async () => void (g = await island('ru')), 60_000)
  beforeEach(() => setLocale('en'))

  it('the morning page', () => {
    const lines = (registry(g, 'daily:sections').all() as Array<{ id: string; line(): { text: string } | null }>).map((s) => `${s.id}: ${s.line()?.text ?? ''}`)
    expect(lines.find((l) => l.startsWith('quests:today'))).toMatch(/: Tasks of the day: \w/)
    expect(lines.find((l) => l.startsWith('shop:today'))).toMatch(/: Tosha has today: [✦\w]/)
    expect(russian(lines)).toEqual([])
  })

  it("the shop's shelves and goods", () => {
    const words = said(drawn(g, 'shop:catalogue').render())
    expect(words).toContain('Every day')
    expect(words).toContain('Shovel')
    expect(russian(words)).toEqual([])
  })

  it('the milestones', () => {
    const words = said(drawn(g, 'quests:milestones').render())
    expect(words).toContain('Angler')
    expect(words).toContain('Milestones')
    expect(russian(words)).toEqual([])
  })

  it('the board, the prices, the festivals and the project', () => {
    windowOf(g, 'projects:project')
    const { select, choices } = (windowOf(g, 'projects:project').component() as VNode<Loose>).props
    for (const project of choices) {
      select(project)
      expect(russian(said(drawn(g, 'projects:project').render()))).toEqual([])
    }
    for (const id of ['quests:board', 'economy:market', 'festivals:journal']) {
      const words = said(drawn(g, id).render())
      expect(words.length, id).toBeGreaterThan(10)
      expect(russian(words), id).toEqual([])
    }
  })

  it('all that the calendar tells of a year', () => {
    const { collect, start } = (windowOf(g, 'calendar:month').component() as VNode<Loose>).props
    const words = (collect(start, start + 365) as Array<{ name: string; note?: string }>).flatMap((e) => [e.name, e.note ?? ''])
    expect(words.length).toBeGreaterThan(100)
    expect(russian(words)).toEqual([])
  })

  it('what a project takes and gives, and who helped', () => {
    const { choices, stagesOf, nameOf, rewardText } = (windowOf(g, 'projects:project').component() as VNode<Loose>).props
    const words = choices.flatMap((p: Loose) => [rewardText(p), ...stagesOf(p).flatMap((s: Loose) => s.accepts.map(nameOf))]) as string[]
    expect(words).toContain('Stick')
    expect(words.join()).toContain('Bench (mint)')
    expect(russian(words)).toEqual([])
  })

  it('missed gifts and bottles', () => {
    const bottles = service(g, 'bottles:service')
    expect(bottles.miss(bottles.washUp().recipeId)).toBe(true)
    const balloons = service(g, 'balloons:service')
    balloons.miss(balloons.spawn().id)
    const words = ['bottles:recovery', 'balloons:recovery'].flatMap((id) => said(drawn(g, id).render()))
    expect(words.join(' ')).toMatch(/Bottles from the Shore.*Balloon Gifts/)
    expect(russian(words)).toEqual([])
  })

  it('that a treasure is found', () => {
    service(g, 'treasure:service').discover('treasure:cove_chest')
    expect(g.ui.toasts.value.at(-1)!.text).toBe('Treasure found: Chest by the cove!')
  })

  it('of a rare find', () => {
    const ids = new Set<string>()
    for (let i = 0; i < 2000 && !ids.size; i++) {
      const got = g.hooks.run('items:fresh' as never, 'decor:bench_mint' as never, {} as never) as unknown as string
      if (got !== 'decor:bench_mint') ids.add(got)
    }
    expect(ids.size).toBe(1)
    expect(g.ui.notices.value[0]!.text).toMatch(/^A rare find: ✦ Bench \(mint\) with [a-z ]+!$/)
  })

  it('how the first day ends', () => {
    g.commands
      .all()
      .find((c) => c.name === 'intro')!
      .run(['skip'], {} as never)
    expect(g.ui.toasts.value.at(-1)!.text).toBe(`🏝️ The island of “${g.sessions.session.name}” is your home. Have a lovely first day! ✿`)
  })

  it('a recipe card of a recipe already known', () => {
    service(g, 'crafting:book').learn('crafting:bonfire')
    g.interactionDefs.get('crafting:learn')!.run({ actor: player(g), held: 'crafting:card_bonfire' } as never)
    expect(g.ui.toasts.value.at(-1)!.text).toBe('You already know this recipe.')
  })

  it('the talk with a guest of a fair', () => {
    const fair = registry(g, 'events:calendar')
      .all()
      .find((e: Loose) => e.guest && e.shop.length)
    g.commands
      .all()
      .find((c) => c.name === 'event')!
      .run([fair.id], {} as never)
    for (const s of g.scheduler.list()) if (s.owner === 'events') for (let i = 0; i < 3; i++) s.run({ dt: 5, time: 0 } as never)
    const guest = g.entities.world.entities.find((e) => e.guest)!
    const def = g.interactionDefs.get('events:talk')!
    const ctx = { actor: player(g), target: guest, entities: [guest] } as never
    expect(g.interactions.label(def, ctx)).toMatch(/^Talk to: \w/)
    def.run(ctx)
    const talk = drawn(g, 'events:guest')
    const words = said(talk.render())
    choose(talk.render(), 'Buy')
    words.push(...said(talk.render()))
    // the pockets are full
    service(g, 'economy:wallet').add(1_000_000)
    const slots = player(g).inventory!.slots
    const had = [...slots]
    for (let i = 0; i < slots.length; i++) slots[i] = { id: 'core:shovel', count: 1 }
    const goods = [...walk(talk.render())].find((v) => v.props.name && v.props.onUse)!
    ;(goods.props.onUse as () => void)()
    slots.splice(0, slots.length, ...had)
    const speech = [...walk(talk.render())].find((v) => v.props.speaker)!.props
    expect(speech.text).toBe('Your pockets are full!')
    expect(russian([...words, speech.speaker as string])).toEqual([])
  })
})

describe('in the museum an English player reads', () => {
  let g: HeadlessGame
  let deps: Loose
  beforeAll(async () => {
    g = await island('ru')
    deps = (windowOf(g, 'museum:desk').component() as VNode<Loose>).props.deps
  }, 60_000)
  beforeEach(() => setLocale('en'))
  const look = () => g.interactionDefs.get('museum:look')!
  /** Into a hall, without the veil (there is no page to time it). */
  const enter = (hall: string) => {
    const at = player(g).transform!
    if (g.interiors.current) g.interiors.exit()
    g.interiors.enter(hall, { ...at })
    g.transit.openSpace(hall)
    g.events.emit('interior:changed', { id: hall })
    g.tick(5)
  }
  const showcases = (hall: string) => {
    enter(hall)
    const a = g.interiors.area(hall)
    const words = new Set<string>()
    for (let x = Math.floor(a.x); x < a.x + a.w; x++)
      for (let z = Math.floor(a.z); z < a.z + a.d; z++) {
        const ctx = { actor: player(g), x, y: 9, z, entities: [], held: null, block: '' } as never
        if (!look().when!(ctx)) continue
        words.add(g.interactions.label(look(), ctx))
        look().run(ctx)
        words.add(g.ui.toasts.value.at(-1)!.text)
      }
    return words
  }

  it('the notes at the showcases, empty and filled', () => {
    const halls = ['museum:hall', 'museum:hall_expeditions', 'museum:hall_memory']
    const empty = halls.flatMap((h) => [...showcases(h)])
    expect(empty.length).toBeGreaterThan(10)
    expect(russian(empty)).toEqual([])
    const kinds = new Set<string>([
      ...deps.thematicExhibits().flatMap((e: Loose) => e.speciesIds),
      ...(registry(g, 'museum:archive').all() as Loose[]).map((e) => e.speciesId),
    ])
    for (const id of kinds) {
      service(g, 'items:inventory').add(player(g), id, 1)
      deps.donate(player(g), id)
    }
    const filled = halls.flatMap((h) => [...showcases(h)])
    expect(filled.join()).toContain('Exhibition: ')
    expect(filled.join()).toContain('Archive: ')
    expect(russian(filled)).toEqual([])
  })

  it("the curator's page of halls", () => {
    const desk = drawn(g, 'museum:desk')
    choose(desk.render(), /hall/i)
    const words = said(desk.render())
    expect(words).toContain('Hall of Expeditions')
    expect(russian(words)).toEqual([])
  })
})

describe('on an expedition an English player reads', () => {
  let g: HeadlessGame
  beforeAll(async () => void (g = await island('ru')), 60_000)
  beforeEach(() => setLocale('en'))

  it('the names of the islets, what is to be done there, and every word of the notes', () => {
    const boat = () => said(windowOf(g, 'expeditions:boat').component())
    expect(boat()).toContain('Tidal Caves')
    const place = 'expeditions:caves'
    const at = player(g).transform!
    g.interiors.enter(place, { ...at })
    g.transit.openSpace(place)
    g.events.emit('interior:changed', { id: place })
    const heard: string[] = [...boat()]
    const cells = (id: string) => {
      const def = g.interactionDefs.get(id)!
      const a = g.interiors.area(place)
      const out: Loose[] = []
      for (let x = Math.floor(a.x); x < a.x + a.w; x++)
        for (let z = Math.floor(a.z); z < a.z + a.d; z++) {
          const ctx = { actor: player(g), x, y: 0, z, entities: [] } as Loose
          if (def.when!(ctx)) out.push(ctx)
        }
      expect(out.length).toBeGreaterThan(0)
      return { def, out }
    }
    const goal = cells('expeditions:goal')
    heard.push(g.interactions.label(goal.def, goal.out[0]))
    goal.def.run(goal.out[0])
    heard.push(g.ui.toasts.value.at(-1)!.text)
    const notes = cells('expeditions:read')
    for (const ctx of notes.out) {
      notes.def.run(ctx)
      heard.push(...said(windowOf(g, 'expeditions:note').component()))
    }
    const puzzle = cells('expeditions:puzzle')
    for (const ctx of puzzle.out) {
      heard.push(g.interactions.label(puzzle.def, ctx))
      for (let i = 0; i < 3 && puzzle.def.when!(ctx); i++) puzzle.def.run(ctx)
    }
    heard.push(...g.ui.notices.value.map((n) => n.text))
    // the journal, all notes listed
    g.ui.close()
    for (const v of walk(windowOf(g, 'expeditions:note').component())) if (typeof v.props.onClick === 'function') (v.props.onClick as () => void)()
    heard.push(...said(windowOf(g, 'expeditions:note').component()))
    expect(heard.length).toBeGreaterThan(30)
    expect(russian(heard)).toEqual([])
  })
})
