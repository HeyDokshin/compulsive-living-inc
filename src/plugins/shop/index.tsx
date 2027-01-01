/**
 * The market stall and Тоша, the red panda who runs it. Shelves are data (content/shop/shop.shelves.json5):
 * each takes goods by tag and shows a few of them per day — the same all day, new tomorrow — with a
 * daily stock. The shop has five levels (content/shop/shop.levels.json5): each shows more on its
 * shelves, the last adds whole catalogues of wallpapers and floors. Each purchase is asked about
 * first — bells and the thing change hands only on a yes. The first visit of a day, Тоша tells what's
 * new; inside she walks along with you. From the counter you can also open the sell box and prices.
 */
import { definePlugin, type Finish, pickDaily, signal, z, type Entity, type PluginApi, type ReadonlySignal, type RegistryEntry, registerStrings, t } from '@sdk'
import { MOST_TEMPO } from '@shared/idle'
import { hangSigns } from '@shared/signboard'
import { drawOnPlot } from '@shared/smallPlot'
import { setupCatalogue } from './catalogue'
import { Counter } from './counter'
import { finishOfDay, ShelfFinishSchema, type ShelfFinish } from './finishes'
import { toggled } from './liked'
import { ShowSchema, type ShowDef } from './showing'
import { nextLevel, shelfCount, shelfPool } from './levels'
import { setupShopRoom } from './room'
import english from './shop.en.json'

// English under the Russian text: the shopkeeper's lines and the shelves
registerStrings('en', english)

export interface ShelfDef extends RegistryEntry {
  name: string
  /** Goods with this tag, or with any of these. */
  tag?: string | string[]
  /** Tags of goods it never takes. */
  exclude?: string | string[]
  items?: string[]
  count: number
  /** How many it shows at each level (0 all, −1 not yet); none: the same at every level. */
  levels?: number[]
  stock: number
  markup: number
  /** Its goods come in one of these, another every day (none: as they are). */
  finishes?: ShelfFinish[]
  order: number
}

export interface Good {
  id: string
  price: number
  /** How many are left (Infinity = no limit). */
  left: number
  /** The finish it is sold in, and what that is called (a text key). */
  finish?: Finish
  look?: string
}

export interface LevelDef extends RegistryEntry {
  level: number
  bells: number
  items: Array<{ item: string; count: number }>
}

export interface DialogueDef extends RegistryEntry {
  lines: string[]
}

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>

export interface Shop {
  /** Тоша where the player sees her: behind the counter inside (null: the player is not in the shop). */
  keeper(): Obj | null
  /** The player is inside the shop. */
  inside(): boolean
  /** Today's shelves. A thing is on one of them only. */
  today(): Array<{ shelf: ShelfDef; goods: Good[] }>
  /** What a thing is called in the shop today, its finish included. */
  nameOf(itemId: string): string
  buy(actor: Entity, itemId: string): 'ok' | 'poor' | 'full' | 'sold_out' | 'unknown'
  /** The shop's level, 1–5. */
  level(): number
  /** What the next level asks (null: the biggest already). */
  next(): LevelDef | null
  /** Grow the shop a level: takes the bells and materials. */
  upgrade(actor: Entity): 'ok' | 'short' | 'max'
  /** Things given a heart: first in the catalogue, and one hears when they are brought. */
  readonly liked: ReadonlySignal<readonly string[]>
  /** Give a thing a heart, or take it back. */
  like(itemId: string): void
  /** Ask about buying a thing (Тоша names the price; it's bought only on a yes). */
  ask(itemId: string): void
}

declare module '@sdk' {
  interface Components {
    shopStall?: Record<string, never>
    /** Тоша inside her shop, for the pointer: she is an object of the room. A save made in the shop holds it, so it is a component that is kept: it is taken away as the save is loaded, and put there anew. */
    shopKeeper?: Record<string, never>
  }
  interface Registries {
    'shop:shelves': ShelfDef
    'shop:dialogue': DialogueDef
    'shop:levels': LevelDef
    'shop:display': ShowDef
  }
  interface Services {
    'shop:counter': Shop
  }
  interface GameHooks {
    /** Is this thing not sold for now (the big shovel, until the island office is big enough)? */
    'shop:withheld': { value: boolean; ctx: { item: string } }
  }
  interface GameEvents {
    'shop:bought': { id: string; price: number }
    'shop:upgraded': { level: number }
  }
}

export const Config = z.object({
  /** Walls of the room inside (blocks). A hall, higher than a living room: its beams, cabinets and shelves are
   * drawn for four (content/shop/rooms.dressing.json5, tools/models/market.py). */
  wallHeight: z.number().int().min(2).max(8).default(4).meta({ label: 'wall height', step: 1 }),
  /** How large the thing looked at in the catalogue is drawn (px). */
  look: z.number().int().min(128).max(1024).default(640).meta({ label: 'catalogue picture', step: 32 }),
  /** The windows' sill: level with the counters that stand before them. */
  sill: z.number().min(0.5).max(2).default(1.05).meta({ label: 'window sill', step: 0.05 }),
  /** The plot the shop stands on (cells): its door is 120 % of the player (docs/20-visual-rules.md, «Масштаб»),
   * which makes the house 6.9 × 4.1 blocks. */
  width: z.number().int().min(1).max(12).default(7).meta({ step: 1 }),
  depth: z.number().int().min(1).max(12).default(5).meta({ step: 1 }),
  /** How high the house is to what flies or is thrown over it (blocks). */
  height: z.number().int().min(2).max(12).default(7).meta({ step: 1 }),
  /** The board with its name: where it hangs from the middle of the building (blocks: right, up, forward). No model, no board. */
  signboard: z.object({ model: z.string(), x: z.number(), y: z.number(), z: z.number() }).default({ model: 'shop:signboard', x: 1.55, y: 2.3, z: 2.02 }),
  frontRows: z.number().int().min(1).max(4).default(2).meta({ label: 'front rows', step: 1 }),
  /** Keep this far from other big buildings (cells). */
  clearance: z.number().int().min(0).max(10).default(3).meta({ step: 1 }),
  /** Тоша's model, the pace its walk is made for, seconds between nods. */
  keeperSkin: z.string().default('shop:tosha'),
  keeperPace: z.number().min(0.3).max(8).default(2.4).meta({ label: 'keeper pace', step: 0.1 }),
  keeperNods: z.number().min(0.5).max(20).default(2.6).meta({ label: 'nods every (s)', step: 0.1 }),
  /** What she does more or less than others with nothing to do: a brisk one, with an apron to dust and shelves to look over. */
  keeperHabits: z
    .object({ tempo: z.number().min(0).max(MOST_TEMPO).optional(), moves: z.record(z.string(), z.number().min(0)).optional() })
    .default({ tempo: 1.1, moves: { brush: 2, peer: 1.6, rock: 1.3, yawn: 0.3 } }),
  typeSpeed: z.number().min(0.005).max(0.2).default(0.026).meta({ label: 'type speed (s)', step: 0.002 }),
  voicePitch: z.number().min(80).max(1200).default(520).meta({ label: 'voice pitch', step: 10 }),
  /** Inside, Тоша keeps this far from you (cells), behind and to the side. */
  followGap: z.number().min(0.8).max(4).default(1.4).meta({ label: 'follow gap', step: 0.1 }),
  /** Тоша and you don't come closer than this (cells); her half width by the shelves. */
  keeperApart: z.number().min(0.2).max(2).default(0.8).meta({ label: 'keeper apart', step: 0.05 }),
  keeperRadius: z.number().min(0.05).max(0.5).default(0.3).meta({ label: 'keeper radius', step: 0.05 }),
  /** With nowhere for her to step aside, she is leaned on so long before one squeezes past (s). */
  keeperPatience: z.number().min(0).max(10).default(0.6).meta({ label: 'keeper patience (s)', step: 0.1 }),
  followSpeed: z.number().min(0.5).max(8).default(2.6).meta({ label: 'follow speed', step: 0.1 }),
  /** Called from across the shop she comes up at this speed (cells/s), and the close-up waits for her so long at the most (s). */
  comeSpeed: z.number().min(0.5).max(10).default(4.5).meta({ label: 'comes at (cells/s)', step: 0.1 }),
  comeWithin: z.number().min(0).max(20).default(4).meta({ label: 'comes within (s)', step: 0.5 }),
  /** How bright the room's lanterns are by day (the rest of their light is the rooms kit's `lanterns`). */
  lanternDay: z.number().min(0).max(4).default(1.1).meta({ label: 'lanterns by day', step: 0.05 }),
  /** After dark, as the lanterns by the wall don't reach across the room: how bright its ambient light is (1 = as the
   * hour has it), how warm (0…1). */
  nightAmbient: z.number().min(0).max(4).default(1.5).meta({ label: 'room at night', step: 0.05 }),
  nightWarm: z.number().min(0).max(1).default(0.7).meta({ label: 'warm at night', step: 0.05 }),
  /** Lamplight over the island and the aisles: x and z from the room's corner, radius, brightness. */
  pools: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).default([
    [6, 5.8, 3.2, 1],
    [2.2, 5, 2.6, 0.7],
    [9.8, 5, 2.6, 0.7],
  ]),
})

export default definePlugin({
  id: 'shop',
  version: '0.1.0',
  description: 'Лавка Тоши: товары дня, открытки с рецептами, саженцы, семена',
  dependsOn: ['items', 'economy'],
  // after the museum and the sell box: the stall takes the next free plot
  optionalDependsOn: ['characters', 'museum', 'decor', 'nature', 'garden', 'daily', 'cutscene', 'scenes', 'rooms', 'minimap', 'onboarding'],

  setup(api) {
    const cfg = api.config.define(Config)
    const shelves = api.createRegistry<ShelfDef>(
      'shop:shelves',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        tag: z.union([z.string(), z.array(z.string())]).optional(),
        exclude: z.union([z.string(), z.array(z.string())]).optional(),
        items: z.array(z.string()).optional(),
        count: z.number().int().min(0).default(0),
        levels: z.array(z.number().int().min(-1)).optional(),
        stock: z.number().int().min(0).default(0),
        markup: z.number().min(0).default(1),
        finishes: z.array(ShelfFinishSchema).optional(),
        order: z.number().default(0),
      }),
    )
    api.createRegistry<DialogueDef>('shop:dialogue', z.looseObject({ id: z.string(), lines: z.array(z.string()).min(1) }))
    const levels = api.createRegistry<LevelDef>(
      'shop:levels',
      z.looseObject({
        id: z.string(),
        level: z.number().int().min(2).max(5),
        bells: z.number().int().min(0),
        items: z.array(z.object({ item: z.string(), count: z.number().int().min(1) })).default([]),
      }),
    )
    const showing = api.createRegistry<ShowDef>('shop:display', ShowSchema)
    api.components.define('shopStall', z.object({}))
    api.components.define('shopKeeper', z.object({}))
    const wallet = () => api.services.get('economy:wallet')
    const inventory = () => api.services.get('items:inventory')
    const items = api.registry('items')

    // Bought today, per item (reset each day); whether we've met; the shop's level; the day Тоша last
    // told what's new.
    let day = -1
    let met = false
    let level = 1
    let newsDay = -1
    /** A thing Тоша is asking about (bought on a yes), and whether she opens with the day's news. */
    const asking = signal<string | null>(null)
    const news = signal(false)
    const bought = new Map<string, number>()
    const version = signal(0)
    const liked = signal<readonly string[]>([])
    const roll = () => {
      if (day === api.time.dayIndex) return
      day = api.time.dayIndex
      bought.clear()
      version.value++
      tellLiked()
    }
    type Saved = { day: number; bought: Record<string, number>; met: boolean; level: number; newsDay: number; liked: readonly string[] }
    api.save.register<Saved>({
      version: 3,
      save: () => ({ day, bought: Object.fromEntries(bought), met, level, newsDay, liked: liked.value }),
      migrations: {
        // v1 had no levels: the shop as it was is the first one
        1: (d) => ({ level: 1, newsDay: -1, ...(d as Omit<Saved, 'level' | 'newsDay' | 'liked'>) }),
        2: (d) => ({ ...(d as Omit<Saved, 'liked'>), liked: [] }),
      },
      load: (d) => {
        day = d.day
        met = d.met
        level = d.level
        newsDay = d.newsDay
        liked.value = d.liked
        bought.clear()
        for (const [id, n] of Object.entries(d.bought)) bought.set(id, n)
      },
    })
    api.events.on('time:day', roll)
    api.events.on('session:started', () => {
      if (api.save.hasData) return
      level = 1
      newsDay = -1
      liked.value = []
    })

    const withheld = (item: string) => api.hooks.run('shop:withheld', false, { item })
    const find = (id: string) => {
      for (const s of shop.today()) for (const g of s.goods) if (g.id === id) return g
    }
    const called = (g: Pick<Good, 'id' | 'look'>) => {
      if (!g.look) return t(items.get(g.id)?.name ?? g.id)
      // (without the colours it has by itself: the finish covers them)
      const plain = api.services.find('decor:pieces')?.of(g.id)?.piece.name ?? items.get(g.id)?.name
      return t('{name} · {look}', { name: t(plain ?? g.id), look: t(g.look) })
    }
    const shop: Shop = {
      keeper: () => (room.inside() ? room.keeper() : null),
      inside: () => room.inside(),
      today: () => {
        roll()
        const shown = new Set<string>()
        return shelves
          .all()
          .sort((a, b) => a.order - b.order)
          .flatMap((shelf) => {
            const count = shelfCount(shelf, level)
            return count === null ? [] : [{ shelf, count }]
          })
          .map(({ shelf, count }) => {
            // (bought by its id: what stands on a shelf as it is does not come in a finish the same day)
            const pool = shelfPool(shelf, items, withheld).filter((id) => !shelf.finishes || !shown.has(id))
            const ids = count > 0 ? pickDaily(pool, count, api.world.seed, api.time.dayIndex, shelf.id) : pool
            return {
              shelf,
              goods: ids.map((id): Good => {
                shown.add(id)
                const made = finishOfDay(shelf.finishes, api.world.seed, api.time.dayIndex, id)
                return {
                  id,
                  price: Math.max(1, Math.round((items.get(id)?.price ?? 0) * shelf.markup * (made?.markup ?? 1))),
                  left: shelf.stock > 0 ? Math.max(0, shelf.stock - (bought.get(id) ?? 0)) : Infinity,
                  ...(made && { finish: made.finish, look: made.name }),
                }
              }),
            }
          })
          .filter((s) => s.goods.length)
      },
      nameOf: (id) => called(find(id) ?? { id }),
      buy: (actor, id) => {
        const g = find(id)
        if (!g) return 'unknown'
        if (g.left <= 0) return 'sold_out'
        if (wallet().bells.value < g.price) return 'poor'
        if (inventory().add(actor, id, 1, { quiet: true, fresh: true, finish: g.finish }) > 0) return 'full'
        wallet().spend(g.price)
        bought.set(id, (bought.get(id) ?? 0) + 1)
        version.value++
        api.events.emit('shop:bought', { id, price: g.price })
        api.deeds.did('buy', { id, of: 'items' })
        api.audio.play('economy:coins')
        return 'ok'
      },
      level: () => level,
      next: () => nextLevel(levels.all(), level),
      upgrade: (actor) => {
        const n = shop.next()
        if (!n) return 'max'
        const inv = inventory()
        if (wallet().bells.value < n.bells || n.items.some((it) => inv.count(actor, it.item) < it.count)) return 'short'
        wallet().spend(n.bells)
        for (const it of n.items) inv.remove(actor, it.item, it.count)
        level = n.level
        version.value++
        api.events.emit('shop:upgraded', { level })
        api.audio.play('economy:coins')
        return 'ok'
      },
      liked,
      like: (id) => void (liked.value = toggled(liked.value, id)),
      ask: (id) => {
        asking.value = id
        api.ui.open('shop:counter')
      },
    }
    api.services.provide('shop:counter', shop)
    /** A quiet word on the phone when something with a heart is among what is new today (what is always there is no news). */
    function tellLiked() {
      const names = shop
        .today()
        .filter((s) => s.shelf.count > 0)
        .flatMap((s) => s.goods.filter((g) => liked.value.includes(g.id)).map(called))
      if (names.length) api.ui.notify(t('У Тоши сегодня есть то, что вам нравится: {v}.', { v: names.join(', ') }), { icon: 'heart' })
    }

    // --- the stall -----------------------------------------------------------------------------
    const stalls = () => [...api.entities.query('shopStall', 'transform')]
    api.findRegistry('minimap:marks')?.register({
      id: 'shop:stall',
      color: '#d9a23c',
      icon: 'shop',
      label: 'Лавка Тоши',
      order: 12,
      of: 'shopStall',
      always: () => api.services.find('onboarding:stage')?.value === 'shop',
    })
    const site = () => ({ w: cfg.width, d: cfg.depth, front: cfg.frontRows, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance })
    const stallModel = () => ({
      shape: 'voxel' as const,
      ref: 'shop:stall',
      size: [cfg.width, cfg.height, cfg.depth] as [number, number, number],
      color: '#d9a56c',
      anchor: 'bottom' as const,
    })
    const placeStall = () => {
      const spec = site()
      const plot = api.placement.find({ x: api.placement.sizeX / 2 - cfg.width / 2, z: api.placement.sizeZ / 2 - cfg.depth / 2 }, spec, 2)
      if (!plot) return null
      api.placement.clear(plot, spec)
      return api.entities.spawn({
        name: 'Лавка Тоши',
        transform: { x: plot.x + cfg.width / 2, y: plot.y, z: plot.z + cfg.depth / 2, rotY: 0 },
        model: stallModel(),
        blocker: { w: cfg.width, d: cfg.depth, h: cfg.height },
        shopStall: {},
      })
    }
    const hang = hangSigns(api, stalls, cfg.signboard, { w: cfg.width, d: cfg.depth })
    api.events.on('session:started', () => {
      roll()
      if (!stalls().length && !placeStall()) api.log.warn('no place for the shop stall')
      // a shop from a save made when it was an open stall: as big as the house is, its front where it was
      for (const e of stalls()) {
        // no room anywhere: it stays the size it was, drawn as small as its plot lets it
        if (api.placement.grow(e, { w: cfg.width, d: cfg.depth, h: cfg.height }, site()) === 'stuck') api.log.warn('no room for the shop to grow')
        drawOnPlot(api, e, stallModel(), { w: cfg.width, d: cfg.depth })
      }
      hang()
    })

    const look = {
      ref: cfg.keeperSkin,
      pace: cfg.keeperPace,
      nodEvery: cfg.keeperNods,
      habits: cfg.keeperHabits,
    }
    let talking = false
    const players = api.entities.query('player', 'transform')

    /** Her window is open. */
    let calls = false
    // inside the shop: goods on the shelves, Tosha behind the counter
    const room = setupShopRoom(api, {
      shop,
      walls: cfg.wallHeight,
      sill: cfg.sill,
      version,
      look,
      follow: { gap: cfg.followGap, speed: cfg.followSpeed },
      come: { speed: cfg.comeSpeed, within: cfg.comeWithin },
      body: { apart: cfg.keeperApart, radius: cfg.keeperRadius, patience: cfg.keeperPatience },
      showing,
      night: { ambient: cfg.nightAmbient, warm: cfg.nightWarm },
      light: { day: cfg.lanternDay },
      pools: cfg.pools,
      onCounter: () => void api.ui.open('shop:counter'),
      // the first visit of a day: Тоша tells what's new
      arrived: () => {
        if (newsDay === api.time.dayIndex) return
        // not over the first day's introduction (Тоша hands the kit over in a scene of her own)
        if (api.services.find('onboarding:stage')?.value !== 'done') return
        if (api.services.find('scenes:play')?.current.value) return
        newsDay = api.time.dayIndex
        news.value = true
        api.ui.open('shop:counter')
      },
      talking: () => talking,
      called: () => calls,
    })
    api.registry('interactions').register({
      id: 'shop:talk',
      entity: 'shopStall',
      priority: 50,
      anim: 'none',
      sound: 'ui:open',
      label: 'Зайти в лавку',
      run: (ctx) => room.enter(ctx.actor),
    })
    api.events.on('ui:opened', ({ id }) => void (calls = id === 'shop:counter'))
    api.events.on('ui:closed', ({ id }) => id === 'shop:counter' && (calls = false))
    // talking to Tosha is a close-up of the two of you, once she has come up
    if (api.services.find('cutscene:talk'))
      api.services.find('cutscene:talk')?.conversation('shop:counter', () => (room.inside() ? room.beside() : null), null, undefined, room.reaches)
    api.ui.window({
      id: 'shop:counter',
      title: 'Лавка Тоши',
      align: 'bottom',
      component: () => (
        <Counter
          api={api}
          shop={shop}
          version={version}
          firstMeeting={() => {
            const first = !met
            met = true
            return first
          }}
          asking={asking}
          news={news}
          setTalking={(on) => void (talking = on)}
          typeSpeed={cfg.typeSpeed}
          voicePitch={cfg.voicePitch}
        />
      ),
    })

    setupCatalogue(api, shop, version, cfg.look)

    api.findRegistry('daily:sections')?.register({
      id: 'shop:today',
      order: 35,
      line: () => {
        const daily = shop.today().filter((s) => s.shelf.count > 0)
        const names = daily.flatMap((s) => s.goods.map(called)).slice(0, 4)
        return names.length && stalls().length ? { icon: '🛍', text: t('У Тоши сегодня: {v}.', { v: names.join(', ') }) } : null
      },
    })

    api.commands.register({
      name: 'shop',
      description: 'Товары дня в лавке · shop in (зайти внутрь)',
      usage: '[in]',
      run: ([what]) => {
        if (what === 'in') {
          for (const pl of players) room.enter(pl)
          return 'в лавке'
        }
        return shop
          .today()
          .map((s) => `${s.shelf.name}: ${s.goods.map((g) => `${called(g)} ${g.price}🪙${Number.isFinite(g.left) ? ` (${g.left})` : ''}`).join(', ')}`)
          .join('\n')
      },
    })
  },
})
