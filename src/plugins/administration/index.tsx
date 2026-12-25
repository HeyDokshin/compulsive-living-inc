/**
 * The island office (stage 36): a building where the player decides who lives on the island and where
 * the homes stand. Level 1: move a home with a plot marker, ask a tourist to stay, ask a resident to
 * move away (confirmed; the friendship is kept). Level 2: order the next house and the shop's next
 * level from here. Its own levels are bought in parts, one after another (content/administration).
 *
 * The rules of paying are pure (logic.ts); what it asks of the neighbours it asks through
 * `villagers:office` and `villagers:tourists`, of buildings through their own services.
 */
import { definePlugin, signal, t, z, type Signal } from '@sdk'
import { hangSigns } from '@shared/signboard'
import { drawOnPlot } from '@shared/smallPlot'
import { arrivals, pageCount, pageOf, priceOf, type CatalogDef } from './catalog'
import { funded, give, loadOffice, nextLevel, noFund, payable, type Cost, type LevelDef, type OfficeState } from './logic'
import './strings'
import { OfficeWindow } from './ui'

/** What the office's window does (and tests, without a window). */
export interface Desk {
  readonly state: Signal<OfficeState>
  levels(): LevelDef[]
  /** The level being paid for (null: all five are there). */
  next(): LevelDef | null
  /** Bring whistles or things towards the next level, as many as are wanted and the player has: how many were taken. */
  bring(gift: { bells: number } | { item: string; count: number }): number
  /** A plot marker for this resident's home (replacing the one given before). */
  marker(id: string): boolean
  moveCost: number
  /** The office's level from which buildings are improved here. */
  buildingsLevel: number
  /** The catalogue's open pages, with what each holds and for how much. */
  catalog(): Array<{ def: CatalogDef; goods: Array<{ id: string; price: number }> }>
  /** Order a thing of the catalogue: paid for now, it comes the next morning. */
  order(item: string): 'ok' | 'poor' | 'closed'
  /** What a house in place of a neighbour's tent costs. */
  homeCost: Cost
  /** Have a house built over a neighbour's tent (from the level that opens buildings). */
  buildHome(id: string): 'ok' | 'poor' | 'short' | 'built' | 'locked'
}

declare module '@sdk' {
  interface Components {
    office?: Record<string, never>
  }
  interface Registries {
    'administration:levels': LevelDef
    'administration:catalogs': CatalogDef
  }
  interface Services {
    'administration:desk': Desk
  }
  interface GameEvents {
    'administration:level': { level: number }
  }
}

export const Config = z.object({
  /** The building (a model id), and the plot it stands on (cells): the hall's door is 120 % of the player
   * (docs/20-visual-rules.md, «Масштаб»), which makes it 6.7 × 5.4 blocks. */
  building: z.string().default('administration:office'),
  width: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  depth: z.number().int().min(2).max(12).default(6).meta({ step: 1 }),
  /** How high it is to what flies or is thrown over it (blocks). */
  height: z.number().int().min(2).max(12).default(9).meta({ step: 1 }),
  /** The board with its name: where it hangs from the middle of the building (blocks: right, up, forward). No model, no board. */
  signboard: z
    .object({ model: z.string(), x: z.number(), y: z.number(), z: z.number() })
    .default({ model: 'administration:signboard', x: 0.35, y: 2.8, z: 1.74 }),
  /** A neighbour's plot (cells square, as the neighbours' `homeSize`): the marker's cell is its middle. */
  homeSize: z.number().int().min(2).max(8).default(4).meta({ step: 1 }),
  /** Where it stands: this far north of the island's middle (cells), or as near as there is room; free ground around it. */
  offset: z.number().int().min(-40).max(40).default(12).meta({ step: 1 }),
  clearance: z.number().int().min(0).max(10).default(2).meta({ step: 1 }),
  /** Whistles for moving a home. */
  moveCost: z.number().int().min(0).max(100000).default(3000).meta({ label: 'move a home (whistles)', step: 100 }),
  marker: z.string().default('administration:plot_marker'),
  /** The office's level from which buildings are improved here, and what a house over a neighbour's tent costs. */
  buildingsLevel: z.number().int().min(1).max(5).default(2).meta({ step: 1 }),
  homeCost: z
    .object({ bells: z.number().int().min(0).default(8000), items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]) })
    .default({
      bells: 8000,
      items: [
        { item: 'core:wood', count: 20 },
        { item: 'core:stone', count: 10 },
      ],
    }),
  /** What the third level sends by letter, and the shop holds back until then. */
  shovel: z.string().default('landscaping:big_shovel'),
  shovelLevel: z.number().int().min(1).max(5).default(3).meta({ step: 1 }),
  /** What the fifth level sends by letter: the home computer (patterns of one's own are drawn at it). */
  computer: z.string().default('decor:computer_white'),
  computerLevel: z.number().int().min(1).max(5).default(5).meta({ step: 1 }),
})

const CatalogSchema = z.object({
  id: z.string(),
  title: z.string(),
  tag: z.string(),
  exclude: z.array(z.string()).default([]),
  counts: z.array(z.number().int().min(-1)).length(5),
  markup: z.number().min(0.1).max(10).default(1),
  order: z.number().default(0),
})

const LevelSchema = z.object({
  id: z.string(),
  level: z.number().int().min(2).max(5),
  bells: z.number().int().min(0),
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]),
  soon: z.boolean().default(false),
})

export default definePlugin({
  id: 'administration',
  version: '0.1.0',
  description: 'Администрация острова: жители, перестановка домов, улучшение зданий и её собственные уровни',
  dependsOn: ['items', 'villagers'],
  optionalDependsOn: ['economy', 'house', 'shop', 'minimap', 'rating', 'mail'],

  setup(api) {
    const cfg = api.config.define(Config)
    const levels = api.createRegistry<LevelDef>('administration:levels', LevelSchema)
    api.components.define('office', z.object({}))
    const state = signal<OfficeState>(loadOffice(undefined))
    const catalogs = api.createRegistry<CatalogDef>('administration:catalogs', CatalogSchema)
    api.save.register<OfficeState>({
      version: 3,
      save: () => state.value,
      load: (d) => (state.value = loadOffice(d)),
      // 1 → 2: the catalogue's orders and the big shovel of the third level
      // 2 → 3: the home computer of the fifth level
      migrations: { 1: (d) => ({ ...(d as object), orders: [], shovel: false }), 2: (d) => ({ ...(d as object), computer: false }) },
    })

    const inventory = () => api.services.get('items:inventory')
    const wallet = () => api.services.find('economy:wallet') ?? null
    const office = () => api.services.get('villagers:office')
    const nameOf = (id: string) => t(api.services.get('villagers:bond').def(id)?.name ?? id)
    const player = () => api.entities.player()

    // --- the building ---------------------------------------------------------------------------------
    const offices = api.entities.query('office', 'transform')
    const site = () => ({ w: cfg.width, d: cfg.depth, front: 1, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance })
    const model = () => ({
      shape: 'voxel' as const,
      ref: cfg.building,
      size: [cfg.width, cfg.height, cfg.depth] as [number, number, number],
      color: '#f7ecd6',
      anchor: 'bottom' as const,
    })
    const place = () => {
      const spec = site()
      const plot = api.placement.find({ x: api.placement.sizeX / 2 - cfg.width / 2, z: api.placement.sizeZ / 2 - cfg.offset - cfg.depth / 2 }, spec, 0)
      if (!plot) return null
      api.placement.clear(plot, spec)
      return api.entities.spawn({
        name: 'ad.title',
        transform: { x: plot.x + cfg.width / 2, y: plot.y, z: plot.z + cfg.depth / 2, rotY: 0 },
        model: model(),
        blocker: { w: cfg.width, d: cfg.depth, h: cfg.height },
        office: {},
      })
    }
    const hang = hangSigns(api, () => offices, cfg.signboard, { w: cfg.width, d: cfg.depth })
    api.events.on('session:started', () => {
      if (!api.save.hasData) state.value = loadOffice(undefined)
      if (!offices.first && !place()) api.log.warn('no place for the island office')
      // an office from a save made when it was a small house: as big as now, its front where it was
      for (const e of offices) {
        // no room anywhere: it stays the size it was, drawn as small as its plot lets it
        if (api.placement.grow(e, { w: cfg.width, d: cfg.depth, h: cfg.height }, site()) === 'stuck') api.log.warn('no room for the island office to grow')
        drawOnPlot(api, e, model(), { w: cfg.width, d: cfg.depth })
      }
      hang()
      grown()
    })
    api.findRegistry('minimap:marks')?.register({ id: 'administration:office', color: '#3f6f5a', icon: '🏛', label: 'ad.title', order: 13, of: 'office' })
    api.registry('interactions').register({
      id: 'administration:enter',
      entity: 'office',
      priority: 60,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('ad.enter'),
      when: (ctx) => !!ctx.actor.player,
      run: () => void api.ui.open('administration:office'),
    })

    // --- its own levels -------------------------------------------------------------------------------
    const next = () => nextLevel(levels.all(), state.value.level)
    const bring: Desk['bring'] = (gift) => {
      const def = next()
      const actor = player()
      if (!def || !actor) return 0
      // (no more than the player has)
      const have = 'bells' in gift ? (wallet()?.bells.value ?? 0) : inventory().count(actor, gift.item)
      const offer = 'bells' in gift ? { bells: Math.min(gift.bells, have) } : { item: gift.item, count: Math.min(gift.count, have) }
      const { fund, took } = give(def, state.value.fund, offer)
      if (!took) return 0
      if ('bells' in gift) wallet()?.spend(took)
      else inventory().remove(actor, gift.item, took)
      const up = funded(def, fund)
      state.value = up ? { ...state.value, level: def.level, fund: noFund() } : { ...state.value, fund }
      api.audio.play('economy:coins')
      if (up) {
        api.ui.notify(t('ad.growth.up', { level: def.level }), { icon: '🏛' })
        api.events.emit('administration:level', { level: def.level })
        grown()
      }
      return took
    }

    // --- the big shovel and the home computer: each sent once when the office is big enough; the shop holds the shovel back until then
    const post = (text: string, item: string) => {
      const mail = api.services.find('mail:box')
      if (mail) mail.send({ from: t('ad.title'), text, gift: { item, count: 1 } })
      else if (player()) inventory().give(player()!, item, 1)
    }
    const grown = () => {
      const actor = player()
      if (!actor) return
      if (!state.value.shovel && state.value.level >= cfg.shovelLevel) {
        if (inventory().count(actor, cfg.shovel) === 0) post(t('ad.shovel.letter'), cfg.shovel)
        state.value = { ...state.value, shovel: true }
      }
      if (!state.value.computer && state.value.level >= cfg.computerLevel) {
        post(t('ad.computer.letter'), cfg.computer)
        state.value = { ...state.value, computer: true }
      }
    }
    api.hooks.tap('shop:withheld', (is, { item }) => is || (item === cfg.shovel && state.value.level < cfg.shovelLevel))

    // --- the catalogue ----------------------------------------------------------------------------------
    const items = api.registry('items')
    const catalog: Desk['catalog'] = () =>
      catalogs
        .all()
        .sort((a, b) => a.order - b.order)
        .flatMap((def) => {
          const count = pageCount(def, state.value.level)
          if (count === null) return []
          const pool = items
            .tagged(def.tag)
            .map((i) => i.id)
            .filter((id) => !def.exclude.some((x) => items.isTagged(id, x)))
          const goods = pageOf(pool, count, api.world.seed, def.id).map((id) => ({ id, price: priceOf(items.get(id)?.price ?? 0, def.markup) }))
          return goods.length ? [{ def, goods }] : []
        })
    const order: Desk['order'] = (item) => {
      const good = catalog()
        .flatMap((c) => c.goods)
        .find((g) => g.id === item)
      if (!good) return 'closed'
      if (!wallet()?.spend(good.price)) return 'poor'
      state.value = { ...state.value, orders: [...state.value.orders, { item, day: api.time.dayIndex }] }
      api.audio.play('economy:coins')
      return 'ok'
    }
    // (what came leaves the list in the same step: a load or a date set back brings nothing twice)
    api.events.on('time:day', ({ dayIndex }) => {
      if (!state.value.orders.length) return
      const { come, wait } = arrivals(state.value.orders, dayIndex)
      state.value = { ...state.value, orders: wait }
      for (const o of come) post(t('ad.catalog.letter', { name: t(items.get(o.item)?.name ?? o.item) }), o.item)
    })

    // --- a house over a neighbour's tent ---------------------------------------------------------------
    const buildHome: Desk['buildHome'] = (id) => {
      const actor = player()
      if (state.value.level < cfg.buildingsLevel || !actor) return 'locked'
      if (!office().inTent(id)) return 'built'
      const may = payable(cfg.homeCost, wallet()?.bells.value ?? 0, (item) => inventory().count(actor, item))
      if (may !== 'ok') return may
      // (built first: nothing is taken for a house that could not be put up)
      if (!office().build(id)) return 'locked'
      if (cfg.homeCost.bells > 0) wallet()?.spend(cfg.homeCost.bells)
      for (const it of cfg.homeCost.items) inventory().remove(actor, it.item, it.count)
      api.audio.play('economy:coins')
      return 'ok'
    }

    // --- moving a home --------------------------------------------------------------------------------
    const marker: Desk['marker'] = (id) => {
      const actor = player()
      if (!actor || !api.services.get('villagers:bond').get(id)) return false
      const inv = inventory()
      inv.remove(actor, cfg.marker, inv.count(actor, cfg.marker))
      inv.give(actor, cfg.marker, 1, { quiet: true })
      state.value = { ...state.value, marker: id }
      api.ui.notify(t('ad.marker.given', { name: nameOf(id), cost: cfg.moveCost }), { icon: '📍' })
      return true
    }
    /** The plot whose middle is the cell pointed at. */
    const corner = (x: number, z: number) => ({ x: x - Math.floor(cfg.homeSize / 2), z: z - Math.floor(cfg.homeSize / 2) })
    api.registry('interactions').register({
      id: 'administration:move_home',
      tool: cfg.marker,
      priority: 40,
      anim: 'dig',
      label: () => t('ad.marker.use', { name: state.value.marker ? nameOf(state.value.marker) : '' }),
      when: (ctx) => !!ctx.actor.player && !api.interiors.current && !!state.value.marker && !ctx.entities.length,
      run: (ctx) => {
        const id = state.value.marker!
        const say = (key: string) => (api.ui.notify(t(key, { name: nameOf(id), cost: cfg.moveCost }), { icon: '📍' }), false)
        const done = () => {
          inventory().remove(ctx.actor, cfg.marker, 1)
          state.value = { ...state.value, marker: null }
        }
        if (!api.services.get('villagers:bond').get(id)) return (done(), say('ad.marker.gone'))
        const at = corner(ctx.x, ctx.z)
        if (!office().fits(id, at.x, at.z)) return say('ad.marker.nofit')
        if (cfg.moveCost > 0 && !wallet()?.spend(cfg.moveCost)) return say('ad.marker.poor')
        if (!office().moveHome(id, at.x, at.z)) {
          wallet()?.add(cfg.moveCost)
          return say('ad.marker.nofit')
        }
        done()
        say('ad.marker.moved')
        return true
      },
    })

    const desk: Desk = {
      state,
      levels: () => levels.all(),
      next,
      bring,
      marker,
      moveCost: cfg.moveCost,
      catalog,
      order,
      homeCost: cfg.homeCost,
      buildHome,
      buildingsLevel: cfg.buildingsLevel,
    }
    api.services.provide('administration:desk', desk)
    api.ui.window({
      id: 'administration:office',
      get title() {
        return t('ad.title')
      },
      component: () => <OfficeWindow api={api} desk={desk} />,
    })

    api.commands.register({
      name: 'office',
      description: 'Администрация: office (уровень и взносы) · office level N · office open',
      usage: '[level N | open]',
      run: ([what, n]) => {
        if (what === 'level') {
          state.value = { ...state.value, level: Math.max(1, Math.min(5, Number(n) || 1)), fund: noFund() }
          grown()
        }
        if (what === 'open') api.ui.open('administration:office')
        const s = state.value
        return `уровень ${s.level} · внесено ${s.fund.bells} 🪙 ${Object.entries(s.fund.items)
          .map(([id, c]) => `${id}×${c}`)
          .join(' ')} · колышек: ${s.marker ?? '—'} · заказов: ${s.orders.length}`
      },
    })
  },
})
