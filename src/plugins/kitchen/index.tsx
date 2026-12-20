/**
 * The shared kitchen: a stove near the middle of the island (more can be set out) cooks 24 dishes and
 * drinks from the garden's harvest, fruit, fish and flowers (content/kitchen). Eight recipes are known
 * from the start; the rest come as errands' rewards, from neighbours given something from the garden
 * or the kitchen, and written on the island's finds. The stove's board holds one-time errands (two at
 * a time, in order), four themed tastings and a table to fill for each season. Nothing closes because
 * of a date: a season's table waits for its season next year, what was handed in stays.
 */
import { definePlugin, t, tally, z, type Entity, type Ingredient, type RegistryEntry, type Season } from '@sdk'
import {
  fillOrder,
  freshKitchen,
  loadKitchen,
  nextToLearn,
  openErrands,
  orderDone,
  orderOpen,
  take,
  tastingPick,
  type KitchenState,
  type LearnWay,
  type OrderLine,
  type Want,
} from './book'
import { KitchenWindow } from './window'
import './strings'

export interface Reward {
  bells?: number
  recipe?: string
  items?: Array<{ item: string; count: number }>
}
/** The island's cookbook, for other plugins. */
export interface KitchenBook {
  knows(dish: string): boolean
  /** Teach a dish; false: unknown dish, or known already. */
  learn(dish: string): boolean
}
export interface DishDef extends RegistryEntry {
  short: string
  /** A text key of its own (a dish of another pack); otherwise `kitchen.d.<short>`. */
  name?: string
  kind: 'dish' | 'drink'
  ware: string
  f: string
  F: string
  learn: LearnWay
  seasons: Season[]
  price: number
  ingredients: Ingredient[]
}
export interface ErrandDef extends RegistryEntry {
  order: number
  from: string
  ask: Want
  reward: Reward
}
export interface TastingDef extends RegistryEntry {
  order: number
  tag: string
  distinct: number
  reward: Reward
}
export interface OrderSetDef extends RegistryEntry {
  season: Season
  lines: OrderLine[]
  reward: Reward
}

/** What the window asks the kitchen to do. */
export interface Kitchen {
  state: () => KitchenState
  dishes: () => DishDef[]
  errands: () => ErrandDef[]
  tastings: () => TastingDef[]
  orders: () => OrderSetDef[]
  knows: (dish: string) => boolean
  dishName: (d: DishDef) => string
  itemName: (id: string) => string
  wantName: (w: Want) => string
  villagerName: (id: string) => string
  rewardText: (r: Reward) => string
  cook: (actor: Entity, d: DishDef) => boolean
  give: (actor: Entity, e: ErrandDef) => boolean
  taste: (actor: Entity, t: TastingDef) => boolean
  hand: (actor: Entity, o: OrderSetDef) => boolean
  season: () => Season
}

const Reward = z.object({
  bells: z.number().int().min(0).optional(),
  recipe: z.string().optional(),
  items: z.array(z.object({ item: z.string(), count: z.number().int().min(1).default(1) })).optional(),
})
const Season = z.enum(['spring', 'summer', 'autumn', 'winter'])
const Want = z.object({ item: z.string().optional(), tag: z.string().optional(), count: z.number().int().min(1).default(1) })
const DishSchema = z.looseObject({
  id: z.string(),
  short: z.string(),
  name: z.string().optional(),
  kind: z.enum(['dish', 'drink']).default('dish'),
  ware: z.string(),
  f: z.string(),
  F: z.string(),
  learn: z.enum(['start', 'errand', 'villager', 'explore', 'gift']).default('start'),
  seasons: z.array(Season).default([]),
  tags: z.array(z.string()).optional(),
  price: z.number().int().min(0).default(200),
  ingredients: z.array(Want).min(1),
})
const ErrandSchema = z.looseObject({ id: z.string(), order: z.number(), from: z.string(), ask: Want, reward: Reward })
const TastingSchema = z.looseObject({ id: z.string(), order: z.number(), tag: z.string(), distinct: z.number().int().min(1), reward: Reward })
const OrderSchema = z.looseObject({
  id: z.string(),
  season: Season,
  lines: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).min(1),
  reward: Reward,
})

declare module '@sdk' {
  interface Registries {
    'kitchen:dishes': DishDef
    'kitchen:errands': ErrandDef
    'kitchen:tastings': TastingDef
    'kitchen:orders': OrderSetDef
  }
  interface Services {
    'kitchen:book': KitchenBook
  }
  interface GameEvents {
    'kitchen:cooked': { dish: string }
    'kitchen:errand': { id: string }
    'kitchen:tasting': { id: string }
    'kitchen:order': { id: string }
    'kitchen:learned': { dish: string; way: string }
  }
}

const Config = z.object({
  /** The decor piece that works as a stove. */
  stovePiece: z.string().default('kitchen:stove'),
  /** Errands open on the board at a time. */
  openErrands: z.number().int().min(1).max(6).default(2).meta({ label: 'open errands', step: 1 }),
  /** The stove stands this many cells from the island's middle at least (the workbench is nearer). */
  stoveRing: z.number().int().min(2).max(30).default(6).meta({ label: 'stove ring', step: 1 }),
  /** Neighbours tell at most this many recipes a day. */
  villagerRecipesPerDay: z.number().int().min(0).max(4).default(1).meta({ label: 'neighbour recipes / day', step: 1 }),
})
export type KitchenConfig = z.infer<typeof Config>

const TAG_KEYS: Record<string, string> = {
  '#core:fruits': 'kitchen.tag.fruits',
  '#garden:flowers': 'kitchen.tag.flowers',
  '#collection:fish': 'kitchen.tag.fish',
  '#farm:crops': 'kitchen.tag.crops',
  '#kitchen:drinks': 'kitchen.tag.drinks',
  '#kitchen:soups': 'kitchen.tag.soups',
  '#kitchen:dishes': 'kitchen.tag.dishes',
}

export default definePlugin({
  id: 'kitchen',
  version: '0.1.0',
  description: 'Общая кухня: блюда из урожая, поручения соседей, дегустации и сезонный стол',
  dependsOn: ['items', 'decor', 'farm'],
  // placed after the workbench, so the stove takes the next free spot
  optionalDependsOn: ['economy', 'crafting', 'villagers', 'lighthouse', 'museum', 'daily'],

  setup(api) {
    const cfg = api.config.define(Config)
    const dishes = api.createRegistry<DishDef>('kitchen:dishes', DishSchema)
    const errands = api.createRegistry<ErrandDef>('kitchen:errands', ErrandSchema)
    const tastings = api.createRegistry<TastingDef>('kitchen:tastings', TastingSchema)
    const orders = api.createRegistry<OrderSetDef>('kitchen:orders', OrderSchema)
    const items = api.registry('items')
    const inventory = () => api.services.get('items:inventory')
    const decor = () => api.services.get('decor:pieces')

    let state = freshKitchen()
    api.save.register<KitchenState>({ version: 1, save: () => state, load: (d) => void (state = loadKitchen(d)) })
    api.events.on('session:started', () => {
      if (!api.save.hasData) state = freshKitchen()
    })

    // --- dishes are items -----------------------------------------------------------------------
    const dishName = (d: DishDef) => t(d.name ?? `kitchen.d.${d.short}`)
    const registerItems = () => {
      for (const d of dishes.all()) {
        if (items.has(d.id)) continue
        items.register({
          id: d.id,
          name: dishName(d),
          description: t('kitchen.dish.about'),
          stack: 10,
          model: `kitchen:${d.ware}`,
          palette: { f: d.f, F: d.F },
          tags: [d.kind === 'drink' ? 'kitchen:drinks' : 'kitchen:dishes', ...d.seasons.map((s) => `kitchen:${s}`), ...((d as { tags?: string[] }).tags ?? [])],
          price: d.price,
          held: { tilt: 0, scale: 1 },
        })
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()

    // --- words ---------------------------------------------------------------------------------------
    const itemName = (id: string) => items.get(id)?.name ?? id
    const wantName = (w: Want) => (w.item ? itemName(w.item) : t(TAG_KEYS[w.tag ?? ''] ?? w.tag ?? ''))
    const villagerName = (id: string) => {
      try {
        return api.registry('villagers:villagers').get(id)?.name ?? id
      } catch {
        return id
      }
    }
    const num = (n: number) => n.toLocaleString(t('kitchen.numLocale'))
    const rewardText = (r: Reward) =>
      [
        ...(r.recipe && dishes.get(r.recipe) ? [t('kitchen.reward.recipe', { name: dishName(dishes.get(r.recipe)!) })] : []),
        ...(r.items ?? []).map((it) => `${itemName(it.item)}${it.count > 1 ? ` ×${it.count}` : ''}`),
        ...(r.bells ? [t('kitchen.reward.bells', { n: num(r.bells) })] : []),
      ].join(', ')

    // --- recipes ------------------------------------------------------------------------------------
    const knows = (id: string) => dishes.get(id)?.learn === 'start' || state.known.includes(id)
    const learn = (id: string, way: string, text?: string) => {
      const d = dishes.get(id)
      if (!d || knows(id)) return false
      state.known.push(id)
      api.events.emit('kitchen:learned', { dish: id, way })
      api.ui.notify(text ?? t('kitchen.learned', { name: dishName(d) }), { icon: '📜' })
      return true
    }
    // someone else teaches a dish (a festival's guest shares a recipe)
    api.services.provide('kitchen:book', { knows, learn: (id) => learn(id, 'gift') })
    // a neighbour given something from the garden or the kitchen tells a recipe (a few a day)
    api.events.on('villagers:gifted', ({ id, item }) => {
      if (!items.isTagged(item, '#farm:crops') && !items.isTagged(item, '#kitchen:dishes') && !items.isTagged(item, '#kitchen:drinks')) return
      const next = nextToLearn(dishes.all(), state.known, 'villager')
      if (!next) return
      for (let i = 0; i < cfg.villagerRecipesPerDay; i++) {
        if (!api.time.claim(`kitchen:villager:${api.time.dayIndex}:${i}`)) continue
        learn(next.id, 'villager', t('kitchen.learned.villager', { who: villagerName(id), name: dishName(next) }))
        return
      }
    })
    // the day's lucky roll of a conversation: a dish, if nobody had a recipe of their own to tell (so: after them)
    const LATER = { priority: 10 }
    api.hooks.tap(
      'villagers:recipe',
      (told, { id }) => {
        if (told) return told
        const next = nextToLearn(dishes.all(), state.known, 'villager')
        return next && learn(next.id, 'villager', t('kitchen.learned.villager', { who: villagerName(id), name: dishName(next) })) ? dishName(next) : null
      },
      LATER,
    )
    // the island's finds have recipes written in their margins
    const explore = () => {
      const next = nextToLearn(dishes.all(), state.known, 'explore')
      if (next) learn(next.id, 'explore', t('kitchen.learned.explore', { name: dishName(next) }))
    }
    api.events.on('lighthouse:found', explore)
    api.events.on('museum:donated', explore)

    // --- giving and taking ----------------------------------------------------------------------
    const pocketOf = (actor: Entity) => tally(inventory().of(actor)?.slots ?? [])
    const hasTag = (id: string, tag: string) => items.isTagged(id, tag)
    const give = (actor: Entity, r: Reward) => {
      const inv = inventory()
      for (const it of r.items ?? []) {
        if (!items.has(it.item)) {
          api.log.warn(`kitchen: no item "${it.item}" to give`)
          continue
        }
        const left = inv.add(actor, it.item, it.count)
        if (left > 0 && actor.transform) inv.spawnDrop(it.item, left, actor.transform.x, actor.transform.y, actor.transform.z)
      }
      if (r.bells && api.services.has('economy:wallet')) api.services.get('economy:wallet').add(r.bells)
      if (r.recipe) learn(r.recipe, 'errand')
    }
    const removeAll = (actor: Entity, taken: Array<[string, number]>) => {
      for (const [id, n] of taken) inventory().remove(actor, id, n)
    }
    const chime = () =>
      [72, 76, 79].forEach((m, i) =>
        api.audio.note({ wave: 'triangle', freq: 440 * 2 ** ((m - 69) / 12), duration: 0.18, gain: 0.08, at: i * 0.09, bus: 'sfx' }),
      )

    const kitchen: Kitchen = {
      state: () => state,
      dishes: () => dishes.all(),
      errands: () => openErrands(errands.all(), state.errands, cfg.openErrands),
      tastings: () => [...tastings.all()].sort((a, b) => a.order - b.order),
      orders: () => orders.all(),
      knows,
      dishName,
      itemName,
      wantName,
      villagerName,
      rewardText,
      season: () => api.time.season,
      cook: (actor, d) => {
        if (!knows(d.id)) return false
        const pocket = pocketOf(actor)
        const all: Array<[string, number]> = []
        for (const ing of d.ingredients) {
          const got = take(ing, pocket, hasTag)
          if (!got) return false
          for (const [id, n] of got) pocket.set(id, (pocket.get(id) ?? 0) - n)
          all.push(...got)
        }
        removeAll(actor, all)
        const left = inventory().add(actor, d.id, 1, { quiet: true, fresh: true })
        if (left && actor.transform) inventory().spawnDrop(d.id, left, actor.transform.x, actor.transform.y, actor.transform.z)
        state.cooked++
        api.audio.play('kitchen:sizzle')
        api.events.emit('kitchen:cooked', { dish: d.id })
        return true
      },
      give: (actor, e) => {
        if (state.errands.includes(e.id) || !kitchen.errands().includes(e)) return false
        const got = take(e.ask, pocketOf(actor), hasTag)
        if (!got) return false
        removeAll(actor, got)
        state.errands.push(e.id)
        api.events.emit('kitchen:errand', { id: e.id })
        api.ui.notify(t('kitchen.errand.done', { name: villagerName(e.from), reward: rewardText(e.reward) }), { icon: '📌' })
        give(actor, e.reward)
        chime()
        return true
      },
      taste: (actor, d) => {
        if (state.tastings.includes(d.id)) return false
        const picked = tastingPick(d.tag, d.distinct, pocketOf(actor), hasTag)
        if (!picked) return false
        removeAll(
          actor,
          picked.map((id) => [id, 1]),
        )
        state.tastings.push(d.id)
        api.events.emit('kitchen:tasting', { id: d.id })
        api.ui.notify(t('kitchen.tasting.done', { title: t(`kitchen.${d.id.split(':')[1]}`), reward: rewardText(d.reward) }), { icon: '🍽' })
        give(actor, d.reward)
        chime()
        return true
      },
      hand: (actor, o) => {
        const got = (state.orders[o.id] ??= [])
        if (orderDone(o.lines, got) || !orderOpen(o.season, api.time.season)) return false
        const given = fillOrder(o.lines, got, pocketOf(actor))
        if (!given.some((n) => n > 0)) return false
        given.forEach((n, i) => n > 0 && inventory().remove(actor, o.lines[i]!.item, n))
        api.audio.play('ui:pop')
        if (orderDone(o.lines, got)) {
          api.events.emit('kitchen:order', { id: o.id })
          api.ui.notify(t('kitchen.order.done', { title: t(`kitchen.o.${o.season}`), reward: rewardText(o.reward) }), { icon: '🧺' })
          give(actor, o.reward)
          chime()
        }
        return true
      },
    }

    // --- the stove -------------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'kitchen:use',
      entity: 'decor',
      priority: 40,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('kitchen.use'),
      when: (ctx) => ctx.target?.decor?.piece === cfg.stovePiece,
      run: () => void api.ui.open('kitchen:stove'),
    })
    interactions.register({
      id: 'kitchen:take',
      entity: 'decor',
      button: 'secondary',
      priority: 20,
      anim: 'pickup',
      sound: 'core:pickup',
      label: () => t('kitchen.take'),
      when: (ctx) => ctx.target?.decor?.piece === cfg.stovePiece,
      run: (ctx) => decor().take(ctx.actor, ctx.target!),
    })
    api.ui.window({ id: 'kitchen:stove', title: t('kitchen.window'), component: () => <KitchenWindow api={api} kitchen={kitchen} /> })

    // one stove near the middle of every island (new ones and older saves alike)
    const stoves = () => [...api.entities.world.with('decor')].filter((e) => e.decor.piece === cfg.stovePiece)
    const placeStove = () => {
      const at = api.placement.find({ x: api.world.sizeX / 2, z: api.world.sizeZ / 2 }, { building: true, ground: ['#core:ground'] }, cfg.stoveRing)
      return at && decor().place(cfg.stovePiece, 'brick', at.x, at.z, 0)
    }
    api.events.on('session:started', () => {
      const key = 'kitchen:stove'
      if (api.time.claimed(key) || api.interiors.current !== null) return
      if (stoves().length || placeStove()) api.time.claim(key)
      else api.log.warn('no place for the stove')
    })

    // the morning narrator mentions the board
    try {
      api.registry('daily:sections').register({
        id: 'kitchen:errands',
        order: 32,
        line: () => {
          const n = kitchen.errands().length
          return n ? { icon: '📌', text: t('kitchen.daily', { count: n }) } : null
        },
      })
    } catch {
      // no morning narrator
    }

    api.commands.register({
      name: 'kitchen',
      description: 'Кухня: kitchen (рецепты) · kitchen all (выучить все) · kitchen stove (печку сюда) · kitchen reset',
      usage: '[all|stove|reset]',
      run: ([what]) => {
        if (what === 'all') for (const d of dishes.all()) if (!knows(d.id)) state.known.push(d.id)
        if (what === 'reset') state = freshKitchen()
        if (what === 'stove') {
          const p = [...api.entities.world.with('player', 'transform')][0]
          if (p) decor().place(cfg.stovePiece, 'brick', Math.floor(p.transform.x) + 1, Math.floor(p.transform.z), 0)
        }
        return [
          ...dishes.all().map((d) => `${knows(d.id) ? '✓' : '·'} ${d.id.padEnd(28)} ${dishName(d)}`),
          `errands ${state.errands.length}/${errands.all().length} · tastings ${state.tastings.length}/${tastings.all().length} · cooked ${state.cooked}`,
        ].join('\n')
      },
    })
  },
})
