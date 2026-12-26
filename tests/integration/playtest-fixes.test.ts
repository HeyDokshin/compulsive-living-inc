/**
 * Regressions of fixes made after plugin tests and a full playtest (HEY-152, HEY-153; tests: HEY-172): each one
 * drives the real plugin or component, with the real pockets where pockets matter.
 */
import { signal } from '@preact/signals'
import type { ComponentChildren, VNode } from 'preact'
import * as THREE from 'three'
import { describe, expect, it, vi } from 'vitest'
import { Interactions } from '../../src/engine/interact/Interactions'
import { t } from '../../src/engine/i18n/i18n'
import type { Entity } from '../../src/engine/types'
import crafting from '../../src/plugins/crafting'
import garden from '../../src/plugins/garden'
import house, { HOME } from '../../src/plugins/house'
import items, { type InventoryService } from '../../src/plugins/items'
import onboarding from '../../src/plugins/onboarding'
import player from '../../src/plugins/player'
import scenes from '../../src/plugins/scenes'
import type { QuestState, RewardDef } from '../../src/plugins/quests'
import { Board } from '../../src/plugins/quests/board'
import villagers, { type Resident } from '../../src/plugins/villagers'
import { Gifts } from '../../src/plugins/villagers/talkParts'
import { Talk } from '../../src/plugins/villagers/talkUi'
import { ui, type PluginApi } from '../../src/sdk'
import { button, mount, walk } from '../helpers/component'
import { type fakeControl, fakeGame, nothing, STAND } from '../helpers/fakeApi'

/** A game with the real pockets; `given()`: what a plugin is given. */
function game() {
  const g = fakeGame()
  g.items({ id: 't:apple', price: 40 }, { id: 't:brick', price: 10, stack: 20 }, { id: 't:chair', price: 200, stack: 1 })
  g.load(items as never)
  const given = () => {
    let api!: PluginApi
    g.load({ id: 'test', setup: (a) => void (api = a) })
    return api
  }
  return { ...g, given, inv: g.services['items:inventory'] as InventoryService }
}
/** Pockets whose every slot holds this. */
const fill = (me: Entity, stack: { id: string; count: number }) => void (me.inventory!.slots = me.inventory!.slots.map(() => ({ ...stack })))

describe('the island board (HEY-152)', () => {
  it('pays out a reward whole, also into pockets with room for part of it', () => {
    const g = game()
    const me = g.player(1)
    fill(me, { id: 't:brick', count: 18 })
    const state = signal({ day: 100, tasks: [], talked: [], bonus: false, points: 50, stats: {}, achievements: {}, projects: {} } as QuestState)
    const bricks = { id: 'quests:bricks', item: 't:brick', count: 5, cost: 30 } as RewardDef
    const board = {
      api: g.given(),
      cfg: { bonus: 10 },
      state,
      touch: () => {},
      catalog: () => [bricks],
      roll: () => {},
    } as unknown as Parameters<typeof Board>[0]
    const sheet = mount(Board, board)
    // (the tabs stand at the end of the heading)
    const heading = [...walk(sheet.render())].find((v) => v.props.end)!
    button(heading.props.end as ComponentChildren, t('qb.catalog'))()
    // the open tab's own component, and in it the row of the brick
    const tab = [...walk(sheet.render())].find((v) => v.props.catalog)!
    const rows = [...walk(mount(tab.type as unknown as typeof Board, board).render())]
    ;(rows.find((v) => v.props.name === 't:brick')!.props.onUse as () => void)()
    expect(state.value.points).toBe(20)
    expect(g.inv.count(me, 't:brick')).toBe(20)
    expect(g.drops()).toEqual([{ id: 't:brick', count: 3 }])
  })
})

describe('the flowers (HEY-152)', () => {
  it('come up once a morning, however often the calendar goes over it', () => {
    const g = game()
    Object.assign(g.api, { placement: { fits: () => STAND } })
    g.registry('blocks').register({ id: 'core:grass', tags: ['core:flora_soil'] } as never, 'test')
    g.registry('garden:species').register(
      { id: 'garden:rose', name: 'Роза', short: 'rose', model: 'garden:rose', colors: { red: '#f00' }, base: ['red'], breeding: [] } as never,
      'test',
    )
    g.load(garden as never)
    // every flower that may breed does
    g.roll(0.1)
    for (const x of [20, 21])
      g.spawn({ flower: { species: 'garden:rose', color: 'red', watered: 100, planted: 90 }, transform: { x: x + 0.5, y: STAND, z: 20.5, rotY: 0 } })
    const flowers = () => [...g.entities].filter((e) => e.flower).length
    g.day(101)
    const born = flowers()
    expect(born).toBe(4) // each of the two has one child
    g.day(100)
    g.day(101)
    expect(flowers()).toBe(born)
  })
})

/** How many gifts a neighbour takes in a day on the test's island. */
const GIFTS_A_DAY = 2

/** A neighbour with the real villagers plugin and the real pockets, and their talk window to press in. */
function neighbour() {
  const g = game()
  const windows: Record<string, () => VNode<Record<string, unknown>>> = {}
  let saver!: { load(d: unknown): void }
  Object.assign(g.api.world as object, { ground: STAND - 1, height: 16 })
  // (this island's own rule, whatever the plugin has it at)
  Object.assign(g.api.config as object, { define: (s: { parse(v: unknown): unknown }) => s.parse({ giftsPerDay: GIFTS_A_DAY }), onChange: () => {} })
  Object.assign(g.api, {
    save: { hasData: true, register: (s: typeof saver) => void (saver ??= s) },
    interiors: { current: null, roomAt: () => null, define: () => {} },
    placement: { find: () => null, clear: () => {}, mark: () => {}, relax: () => null },
    session: { player: 'Тест' },
    engineConfig: { placement: { edge: 2 }, time: { hemisphere: 'north' } },
    commands: { register: () => {} },
    ui: new Proxy(
      { window: (w: { id: string; component(): VNode<Record<string, unknown>> }) => void (windows[w.id] = w.component) },
      {
        get: (o, k) => (k in o ? o[k as never] : nothing),
      },
    ),
  })
  // furniture they may give back: one piece in one colour
  g.items({ id: 't:vase_blue', price: 300, stack: 1 })
  g.services['decor:pieces'] = {
    all: () => [{ id: 't:vase', price: 300, unique: false, variants: [{ id: 'blue' }] }],
    itemId: (piece: string, variant: string) => `${piece}_${variant}`,
  }
  g.load(villagers as never)
  const id = 't:hedgehog'
  g.registry('villagers:personalities').register({ id: 't:calm', name: 'спокойный' } as never, 'test')
  g.registry('villagers:villagers').register(
    { id, name: 'Ёжик', animal: 'hedgehog', head: 'x', personality: 't:calm', phrase: 'фыр', favourite: { of: 't:apple', label: 'яблоки' } } as never,
    'test',
  )
  // two hearts, and their photo had already
  const resident: Resident = {
    points: 50,
    met: true,
    talkDay: 100,
    giftDay: -1,
    gifts: 0,
    request: null,
    requestDay: -1,
    photo: true,
    since: 0,
    leaving: -1,
    level: 2,
  }
  const me = g.player(4)
  return {
    ...g,
    me,
    /** They live here (as a save has them). */
    moveIn: () => saver.load({ residents: { [id]: { ...resident } }, nextArrival: 1000, news: [], past: {} }),
    /** Talking to them: the window's own component, with their props. */
    talk: () => {
      const { props } = windows['villagers:talk']!()
      return mount(Talk, { ...(props as unknown as Parameters<typeof Talk>[0]), who: signal({ villager: { id } } as Entity) })
    },
  }
}

/** Picks a line of a talk's choices. */
const choose = (tree: ComponentChildren, label: string) => {
  for (const v of walk(tree)) {
    const all = v.props.items as Array<[string, () => void] | false> | undefined
    const hit = Array.isArray(all) && all.find((c) => c && c[0] === label)
    if (hit) return hit[1]()
  }
  throw new Error(`no choice "${label}"`)
}

describe('gifts to a neighbour (HEY-152)', () => {
  /** Gives one of these in a talk. */
  const gift = (n: ReturnType<typeof neighbour>, item: string) => {
    const talk = n.talk()
    choose(talk.render(), 'Подарить')
    const things = [...walk(talk.render())].find((v) => (v.type as unknown) === Gifts)!
    button(mount(Gifts, things.props as unknown as Parameters<typeof Gifts>[0]).render(), item)()
  }

  it('are so many a day, also when the calendar goes back and forth', () => {
    const n = neighbour()
    n.moveIn()
    n.inv.add(n.me, 't:brick', 5)
    gift(n, 't:brick')
    gift(n, 't:brick')
    expect(n.inv.count(n.me, 't:brick')).toBe(3)
    n.day(99)
    n.day(100)
    gift(n, 't:brick')
    expect(n.inv.count(n.me, 't:brick')).toBe(3)
    n.day(101)
    gift(n, 't:brick')
    expect(n.inv.count(n.me, 't:brick')).toBe(2)
  })

  it('give back what they give back, also into full pockets', () => {
    const n = neighbour()
    n.moveIn()
    // what they love, and something back every time
    n.roll(0.1)
    fill(n.me, { id: 't:chair', count: 1 })
    n.me.inventory!.slots[0] = { id: 't:apple', count: 2 }
    gift(n, 't:apple')
    expect(n.inv.count(n.me, 't:apple')).toBe(1)
    expect(n.drops()).toEqual([{ id: 't:vase_blue', count: 1 }])
  })
})

describe('wallpaper (HEY-152)', () => {
  it('put up gives back the old one, also into full pockets', () => {
    const g = game()
    // finishes that stack (an item of that id registered first: the house's own are one to a slot, and the one
    // put up always leaves room for the old)
    g.items({ id: 'house:wall_cream', price: 500, stack: 5 }, { id: 'house:wall_sky', price: 500, stack: 5 })
    Object.assign(g.api.world as object, { height: 16, setBlock: () => {} })
    Object.assign(g.api, {
      save: { hasData: false, register: () => {} },
      interiors: { current: HOME, define: () => {}, area: () => ({ x: 0, z: 0, w: 16, d: 16 }), roomAt: () => null },
    })
    g.services['rooms:kit'] = { build: () => ({ dispose: () => {}, setLights: () => {}, setCurtains: () => {} }) }
    g.load(house as never)
    for (const id of ['house:wall_cream', 'house:wall_sky'])
      g.registry('house:finishes').register({ id, kind: 'wall', name: id, block: 'core:planks', look: { material: 'paint', color: '#fff' } } as never, 'test')
    const me = g.player(3)
    fill(me, { id: 't:chair', count: 1 })
    me.inventory!.slots[0] = { id: 'house:wall_sky', count: 2 }
    me.inventory!.equipped = 0
    g.act('house:finish', { actor: me, held: 'house:wall_sky' })
    expect(g.inv.count(me, 'house:wall_sky')).toBe(1)
    expect(g.drops()).toEqual([{ id: 'house:wall_cream', count: 1 }])
  })
})

/** The bench and its lesson with the real crafting plugin: the scene is a stand-in that only records its actions. */
function workshop() {
  const g = game()
  const commands: Record<string, (args: string[]) => string> = {}
  let actions: Record<string, () => void> = {}
  Object.assign(g.api, {
    save: { hasData: false, register: () => {}, saveNow: () => Promise.resolve() },
    commands: { register: (c: { name: string; run(a: string[]): string }) => void (commands[c.name] = c.run) },
  })
  g.services['scenes:play'] = {
    current: { value: null },
    play: (_id: string, o: { actions: Record<string, () => void> }) => ((actions = o.actions), new Promise(() => {})),
  }
  g.services['decor:pieces'] = { place: () => null }
  g.items({ id: 't:log', price: 10 })
  g.load(crafting as never)
  g.registry('crafting:recipes').register(
    { id: 'crafting:bonfire', item: 't:bonfire', ingredients: [{ item: 't:log', count: 3 }], learned: 'card' } as never,
    'test',
  )
  g.events.emit('content:loaded', {} as never)
  const bench = g.spawn({ decor: { piece: 'decor:workbench' }, transform: { x: 11.5, y: STAND, z: 10.5, rotY: 0 } })
  return { ...g, bench, commands, actions: () => actions }
}

describe('the lesson at the bench (HEY-153)', () => {
  it('puts the recipe card into the hands', () => {
    const w = workshop()
    const me = w.player(6)
    w.commands['recipes']!(['lesson'])
    w.actions()['card']!()
    expect(w.inv.held(me)).toBe('crafting:card_bonfire')
    expect(w.inv.count(me, 't:log')).toBe(3)
  })

  it('asks nothing when the bench is used with the card in hand: the card is learned', () => {
    const w = workshop()
    const inter = new Interactions(w.registry('interactions') as never, w.registry('items') as never, w.registry('blocks') as never, w.hooks, w.events)
    const me = w.player(6)
    const at = { actor: me, x: 11, y: STAND, z: 10, block: null, entities: [w.bench], held: 'crafting:card_bonfire', via: 'click' } as never
    expect(inter.options(at).map((d) => d.id)).toEqual(['crafting:learn'])
    // with empty hands the bench still offers both: making things, and taking it away
    expect(inter.options({ ...(at as object), held: null } as never).map((d) => d.id)).toEqual(['crafting:bench', 'crafting:bench_take'])
  })
})

describe('a scene task done (HEY-153)', () => {
  it('stops the player at once: what they were walking up to does not open mid-scene', async () => {
    const g = game()
    const systems: Array<{ run(ctx: { dt: number }): void }> = []
    const control: string[] = []
    Object.assign(g.api, {
      systems: { add: (s: (typeof systems)[0]) => void systems.push(s) },
      session: { player: 'Тест', name: 'Остров' },
    })
    g.services['player:control'] = {
      walking: true,
      stop: () => void control.push('stop'),
    }
    const held = (g.api.control as ReturnType<typeof fakeControl>).holds
    held.onHeld((h) => h.controls && control.push('lock'))
    g.load(scenes as never)
    g.registry('scenes:scripts').register({ id: 't:lesson', steps: [{ task: 't:learn', text: 'Выучи рецепт' }] } as never, 'test')
    g.player(4)
    let learned = false
    const tick = async (dt: number) => {
      for (const s of systems) s.run({ dt })
      await new Promise((r) => setTimeout(r, 0))
    }
    void (g.services['scenes:play'] as { play(id: string, o: object): Promise<unknown> }).play('t:lesson', {
      tasks: { 't:learn': { check: () => learned } },
    })
    await tick(0.1)
    expect(control).toEqual(['lock'])
    expect(held.locked.value).toBe(false) // the task is the player's to do
    expect(held.free).toBe(false) // …and the scene still has the moment
    learned = true
    await tick(0.016)
    // the task's card still says «done» for a moment, and the player already stands still
    expect(control).toEqual(['lock', 'stop', 'lock'])
    expect(held.locked.value).toBe(true)
  })
})

/** One rule of a style sheet: the media it is under (null: none), its selector and declarations. */
type Rule = { media: string | null; selector: string; decls: Record<string, string> }
function cssRules(css: string, media: string | null = null): Rule[] {
  const out: Rule[] = []
  const src = css.replace(/\/\*[\s\S]*?\*\//g, '')
  let i = 0
  while (i < src.length) {
    const open = src.indexOf('{', i)
    if (open < 0) break
    const prelude = src.slice(i, open).trim()
    // the block's end, past blocks inside it
    let depth = 1
    let j = open + 1
    for (; j < src.length && depth; j++) depth += src[j] === '{' ? 1 : src[j] === '}' ? -1 : 0
    const body = src.slice(open + 1, j - 1)
    if (prelude.startsWith('@media')) out.push(...cssRules(body, prelude))
    else if (!prelude.startsWith('@'))
      for (const selector of prelude.split(',').map((s) => s.trim()))
        out.push({
          media,
          selector,
          decls: Object.fromEntries(
            body
              .split(';')
              .map((d) => d.split(/:(.*)/s).map((x) => x.trim()))
              .filter(([k, v]) => k && v) as Array<[string, string]>,
          ),
        })
    i = j
  }
  return out
}
/** The style sheet a plugin's overlay puts into the page as it is first drawn. */
function overlaySheet(plugin: { id: string }, setup: (g: ReturnType<typeof game>) => void = () => {}) {
  const g = game()
  const slots: Array<() => VNode<Record<string, unknown>>> = []
  const sheets: string[] = []
  Object.assign(g.api, {
    save: { hasData: false, register: () => {}, saveNow: () => Promise.resolve() },
    ui: new Proxy(
      { slot: (_where: string, f: () => VNode<Record<string, unknown>>) => void slots.push(f) },
      { get: (o, k) => (k in o ? o[k as never] : nothing) },
    ),
  })
  setup(g)
  g.load(plugin as never)
  vi.stubGlobal('document', {
    createElement: () => ({ textContent: '' }),
    head: { appendChild: (s: { textContent: string }) => void sheets.push(s.textContent) },
  })
  try {
    for (const f of slots) {
      const v = f()
      mount(v.type as (p: object) => ComponentChildren, v.props).render()
    }
  } finally {
    vi.unstubAllGlobals()
  }
  // (a plugin puts its sheet in once a page, and this page is new)
  if (!sheets.length) throw new Error(`${plugin.id}: no style sheet put in`)
  return cssRules(sheets.join('\n'))
}

/** Toasts come in under a hint card wherever the card is, not over it. */
/** Where toasts would come in over a hint card instead of under it (none: nowhere). */
function toastsOver(rules: Rule[], hint: string): string[] {
  const rule = (selector: string, media: string | null) => rules.find((r) => r.selector === selector && r.media === media)?.decls
  const toasts = `.cl-ui:has(${hint}) .cl-toasts`
  const over: string[] = []
  // at the top of the screen: from where the card starts, and lower
  const top = rule(hint, null)?.top ?? '?'
  const under = new RegExp(`^calc\\(${top.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} \\+ [1-9]\\d*px\\)$`)
  if (!under.test(rule(toasts, null)?.top ?? '')) over.push(`top: ${rule(toasts, null)?.top} for a card at ${top}`)
  // where the card goes to the bottom (a phone held upright), toasts stand over it, no longer held at the top
  const media = [...new Set(rules.filter((r) => r.selector === hint && r.media && r.decls.top === 'auto').map((r) => r.media!))]
  if (!media.length) over.push('the card never goes to the bottom')
  /** What a `bottom` adds up to besides the variables. */
  const px = (v = '') => [...v.replace(/(var|env)\([^()]*\)/g, '').matchAll(/(\d+)px/g)].reduce((n, m) => n + Number(m[1]), 0)
  for (const m of media) {
    const t = rule(toasts, m)
    if (t?.top !== 'auto') over.push(`${m}: held at the top (${t?.top})`)
    if (px(t?.bottom) <= px(rule(hint, m)?.bottom)) over.push(`${m}: bottom ${t?.bottom} for a card at ${rule(hint, m)?.bottom}`)
  }
  return over
}

describe('toasts and hints (HEY-153)', () => {
  it("come in under a scene task's card", () => {
    expect(toastsOver(overlaySheet(scenes), '.cl-scene-hint')).toEqual([])
  })

  it('come in under the first day’s hints', () => {
    const render = { three: THREE, add: <T>(o: T) => o, stylize: <T>(m: T) => m }
    const sheet = overlaySheet(onboarding, (g) => Object.assign(g.api, { render: new Proxy(render, { get: (o, k) => (k in o ? o[k as never] : nothing) }) }))
    expect(toastsOver(sheet, '.cl-intro-hint')).toEqual([])
  })
})

describe('the pockets window', () => {
  /** The real pockets' window over pockets of eight: a scroll on the quick bar (two cells), apples in the first pocket. */
  function pocketsWindow() {
    const g = fakeGame()
    const windows: Record<string, { sheet?: string; component(): VNode<Record<string, unknown>> }> = {}
    Object.assign(g.api, {
      ui: new Proxy(
        { window: (w: { id: string; component(): VNode<Record<string, unknown>> }) => void (windows[w.id] = w) },
        {
          get: (o, k) => (k in o ? o[k as never] : nothing),
        },
      ),
    })
    g.items({ id: 't:apple', name: 'Яблоко' }, { id: 't:scroll', name: 'Свиток', stack: 1 })
    g.load(items as never)
    const inv = g.services['items:inventory'] as InventoryService
    const me = g.player(8)
    me.inventory!.hotbar = 2
    me.inventory!.slots[2] = { id: 't:apple', count: 3 }
    me.inventory!.slots[0] = { id: 't:scroll', count: 1 }
    const window = windows['items:pockets']!
    const vnode = window.component()
    const pockets = mount(vnode.type as (p: object) => ComponentChildren, vnode.props)
    const all = () => [...walk(pockets.render())]
    return { inv, me, window, all, cells: () => all().filter((v) => v.type === ui.Cell) }
  }

  it('stands on a sheet: the pockets, then the quick bar, then what the chosen thing can do', () => {
    const { window, all, cells } = pocketsWindow()
    expect(window.sheet).toBe('full')
    // the pockets first (slots 2…7), the quick bar under them (slots 0, 1)
    expect(cells().map((c) => c.props.title)).toEqual(['Яблоко', undefined, undefined, undefined, undefined, undefined, 'Свиток', undefined])
    expect(
      all()
        .filter((v) => v.type === ui.Button)
        .map((v) => v.props.children),
    ).toEqual(['Навести порядок', 'Разделить', 'На землю'])
  })

  it('a click holds a thing', () => {
    const { inv, me, cells } = pocketsWindow()
    ;(cells()[0]!.props.onClick as () => void)()
    expect(inv.held(me)).toBe('t:apple')
    expect(cells()[0]!.props.held).toBe(true)
  })

  it('without a pointer a thing is picked with the second button and put on another cell with it, still in the hands', () => {
    const { inv, me, cells } = pocketsWindow()
    ;(cells()[0]!.props.onClick as () => void)()
    ;(cells()[0]!.props.onSecond as () => void)()
    expect(cells()[0]!.props.carried).toBe(true)
    ;(cells()[7]!.props.onSecond as () => void)()
    expect(me.inventory!.slots.map((s) => s?.id)).toEqual(['t:scroll', 't:apple', undefined, undefined, undefined, undefined, undefined, undefined])
    expect(inv.held(me)).toBe('t:apple') // now on the bar
    expect(cells().some((c) => c.props.carried)).toBe(false)
  })
})

describe('a click on a thing (HEY-153)', () => {
  /**
   * The real player plugin over a stand-in screen: under the pointer the ground is at `ground`, and in front of it
   * stand `drawn` (nearest first) — what `pickThing` meets on the ray, of those its question says yes to.
   */
  function pointing(drawn: (me: Entity) => Entity[], useful: (e: Entity) => boolean) {
    const g = fakeGame()
    const on: Record<string, () => void> = {}
    const walks: Array<{ x: number; z: number }> = []
    const cellOf = (e: Entity) => ({ x: Math.floor(e.transform!.x), z: Math.floor(e.transform!.z) })
    const me = g.spawn({ player: {}, transform: { x: 3.5, y: STAND, z: 3.5, rotY: 0 } })
    const ground = { x: 22, z: 10, t: 20 }
    const things = drawn(me)
    const loose = <T extends object>(o: T) => new Proxy(o, { get: (t, k) => (k in t ? t[k as never] : nothing) })
    Object.assign(g.api, {
      engineConfig: { camera: { zoom: 1 } },
      input: loose({
        action: (name: string) => `player:${name}`,
        on: (name: string, fn: () => void) => void (on[name] = fn),
        onGesture: () => {},
        isDown: () => true,
        pointer: { inside: true, x: 300, y: 200, movedAt: 0 },
        device: { value: 'mouse' },
      }),
      render: loose({
        three: THREE,
        add: <T>(o: T) => o,
        stylize: <T>(m: T) => m,
        camera: { target: { x: 0, y: 0, z: 0 }, forwardXZ: () => ({ x: 1, z: 0 }), camera: new THREE.PerspectiveCamera() },
      }),
      world: {
        ...(g.api.world as object),
        pick: () => ground,
        blockerAt: () => null,
        pickThing: (_x: number, _y: number, within: number, wants: (h: { entity: Entity; x: number; z: number }) => boolean) =>
          within === ground.t ? (things.map((entity) => ({ entity, ...cellOf(entity) })).find(wants) ?? null) : null,
      },
      interactions: loose({
        at: (actor: Entity, x: number, z: number) => ({
          actor,
          x,
          z,
          y: STAND,
          block: null,
          held: null,
          entities: things.filter((e) => cellOf(e).x === x && cellOf(e).z === z),
        }),
        options: (ctx: { entities: Entity[]; target?: Entity }) => {
          const target = ctx.entities.find(useful)
          if (!target) return []
          ctx.target = target
          return [{ id: 'test:use' }]
        },
        find: () => null,
      }),
      walk: loose({
        path: (_from: unknown, spec: { to: { x: number; z: number } }) => (walks.push({ x: spec.to.x, z: spec.to.z }), [spec.to]),
        stand: () => STAND,
      }),
    })
    const api = new Proxy({ ...g.api, id: 'player' }, { get: (o, k) => (k in o ? o[k as never] : nothing) }) as unknown as PluginApi
    // (the cursor's marker is drawn on a canvas)
    vi.stubGlobal('document', { createElement: () => ({ getContext: () => nothing }) })
    try {
      player.start!(api)
    } finally {
      vi.unstubAllGlobals()
    }
    on['player:click']!()
    return walks
  }
  const mailbox = () => ({ transform: { x: 20.5, y: STAND, z: 10.5, rotY: 0 }, mailbox: {} }) as Entity

  it('goes to the thing drawn there, not to the ground behind it', () => {
    expect(
      pointing(
        () => [mailbox()],
        (e) => !!e.mailbox,
      ),
    ).toEqual([{ x: 20, z: 10 }])
  })

  it('goes past what there is nothing to do with, and past oneself', () => {
    expect(
      pointing(
        (me) => [me, mailbox()],
        () => true,
      ),
    ).toEqual([{ x: 20, z: 10 }])
    expect(
      pointing(
        () => [mailbox()],
        () => false,
      ),
    ).toEqual([{ x: 22, z: 10 }])
  })
})
