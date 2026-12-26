/**
 * The market stall and Тоша, the red panda who runs it. Shelves are data (content/shop/shop.shelves.json5):
 * each takes goods by tag and shows a few of them per day — the same all day, new tomorrow — with a
 * daily stock. The shop has five levels (content/shop/shop.levels.json5): each shows more on its
 * shelves, the last adds whole catalogues of wallpapers and floors. Each purchase is asked about
 * first — bells and the thing change hands only on a yes. The first visit of a day, Тоша tells what's
 * new; inside she walks along with you. From the counter you can also open the sell box and prices.
 */
import { definePlugin, pickDaily, signal, z, type Entity, type PluginApi, type RegistryEntry, registerStrings, t } from '@sdk'
import { hangSigns } from '@shared/signboard'
import { drawOnPlot } from '@shared/smallPlot'
import { Catalogue } from './catalogue'
import { Counter } from './counter'
import { DressingSchema, type DressingDef } from './dressing'
import { ShowSchema, type ShowDef } from './showing'
import { nextLevel, shelfCount, shelfPool } from './levels'
import { SHOP_ROOM, setupShopRoom } from './room'
import english from './shop.en.json'

// English under the Russian text: the shopkeeper's lines and the shelves
registerStrings('en', english)

export interface ShelfDef extends RegistryEntry {
  name: string
  tag?: string
  /** Tags of goods it never takes. */
  exclude?: string | string[]
  items?: string[]
  count: number
  /** How many it shows at each level (0 all, −1 not yet); none: the same at every level. */
  levels?: number[]
  stock: number
  markup: number
  order: number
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
  /** Today's shelves: item ids with price and how many are left (Infinity = no limit). */
  today(): Array<{ shelf: ShelfDef; goods: Array<{ id: string; price: number; left: number }> }>
  buy(actor: Entity, itemId: string): 'ok' | 'poor' | 'full' | 'sold_out' | 'unknown'
  /** The shop's level, 1–5. */
  level(): number
  /** What the next level asks (null: the biggest already). */
  next(): LevelDef | null
  /** Grow the shop a level: takes the bells and materials. */
  upgrade(actor: Entity): 'ok' | 'short' | 'max'
  /** Ask about buying a thing (Тоша names the price; it's bought only on a yes). */
  ask(itemId: string): void
}

declare module '@sdk' {
  interface Components {
    shopStall?: Record<string, never>
  }
  interface Registries {
    'shop:shelves': ShelfDef
    'shop:dialogue': DialogueDef
    'shop:levels': LevelDef
    'shop:dressing': DressingDef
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
   * drawn for four (content/shop/shop.dressing.json5, tools/models/market.py). */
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
  keeperScale: z.number().min(0.3).max(3).default(1.2).meta({ label: 'keeper scale', step: 0.05 }),
  /** Тоша's skinned model (without one she is her voxel rig, of the size above), the pace its walk is made for, seconds between nods. */
  keeperSkin: z.string().default('shop:tosha'),
  keeperPace: z.number().min(0.3).max(8).default(2.4).meta({ label: 'keeper pace', step: 0.1 }),
  keeperNods: z.number().min(0.5).max(20).default(2.6).meta({ label: 'nods every (s)', step: 0.1 }),
  typeSpeed: z.number().min(0.005).max(0.2).default(0.026).meta({ label: 'type speed (s)', step: 0.002 }),
  voicePitch: z.number().min(80).max(1200).default(520).meta({ label: 'voice pitch', step: 10 }),
  /** Inside, Тоша keeps this far from you (cells), behind and to the side. */
  followGap: z.number().min(0.8).max(4).default(1.4).meta({ label: 'follow gap', step: 0.1 }),
  /** Тоша and you don't come closer than this (cells); her half width by the shelves. */
  keeperApart: z.number().min(0.2).max(2).default(0.8).meta({ label: 'keeper apart', step: 0.05 }),
  keeperRadius: z.number().min(0.05).max(0.5).default(0.3).meta({ label: 'keeper radius', step: 0.05 }),
  followSpeed: z.number().min(0.5).max(8).default(2.6).meta({ label: 'follow speed', step: 0.1 }),
  /** The room's lanterns: their color, how bright by day and in the middle of the night, how far they light (blocks). */
  lanternColor: z.string().default('#ffc27a').meta({ label: 'lantern color', color: true }),
  lanternDay: z.number().min(0).max(4).default(1.1).meta({ label: 'lanterns by day', step: 0.05 }),
  lanternNight: z.number().min(0).max(4).default(1.3).meta({ label: 'lanterns at night', step: 0.05 }),
  /** After dark, as the lanterns by the wall don't reach across the room: how bright its ambient light is (1 = as the
   * hour has it), how warm (0…1). */
  nightAmbient: z.number().min(0).max(4).default(1.5).meta({ label: 'room at night', step: 0.05 }),
  nightWarm: z.number().min(0).max(1).default(0.7).meta({ label: 'warm at night', step: 0.05 }),
  /** Pools of lamplight painted on the floor and the tops: how bright, when they come on, when they are full (hours of light: the sun sets at 18, see `api.time.sunHour`). */
  pools: z
    .object({
      strength: z.number().min(0).max(4).default(1).meta({ step: 0.05 }),
      from: z.number().min(12).max(24).default(17.5).meta({ step: 0.1 }),
      full: z.number().min(12).max(24).default(20).meta({ step: 0.1 }),
      /** Over the island and the aisles: x and z from the room's corner, radius, brightness. */
      at: z.array(z.tuple([z.number(), z.number(), z.number(), z.number()])).default([
        [6, 5.8, 3.2, 1],
        [2.2, 5, 2.6, 0.7],
        [9.8, 5, 2.6, 0.7],
      ]),
      /** Under each lantern too where the quality level gives lamps no light of their own: radius, brightness. */
      lantern: z.tuple([z.number(), z.number()]).default([2.2, 0.8]),
    })
    .prefault({}),
  lanternReach: z.number().min(0.5).max(12).default(4).meta({ label: 'lantern reach', step: 0.1 }),
})

export default definePlugin({
  id: 'shop',
  version: '0.1.0',
  description: 'Лавка Тоши: товары дня, открытки с рецептами, саженцы, семена',
  dependsOn: ['items', 'economy'],
  // after the museum and the sell box: the stall takes the next free plot
  optionalDependsOn: ['museum', 'decor', 'nature', 'garden', 'daily', 'cutscene', 'scenes', 'rooms', 'minimap', 'onboarding'],

  setup(api) {
    const cfg = api.config.define(Config)
    const shelves = api.createRegistry<ShelfDef>(
      'shop:shelves',
      z.looseObject({
        id: z.string(),
        name: z.string(),
        tag: z.string().optional(),
        exclude: z.union([z.string(), z.array(z.string())]).optional(),
        items: z.array(z.string()).optional(),
        count: z.number().int().min(0).default(0),
        levels: z.array(z.number().int().min(-1)).optional(),
        stock: z.number().int().min(0).default(0),
        markup: z.number().min(0).default(1),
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
    const dressing = api.createRegistry<DressingDef>('shop:dressing', DressingSchema)
    const showing = api.createRegistry<ShowDef>('shop:display', ShowSchema)
    api.components.define('shopStall', z.object({}))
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
    const roll = () => {
      if (day === api.time.dayIndex) return
      day = api.time.dayIndex
      bought.clear()
      version.value++
    }
    type Saved = { day: number; bought: Record<string, number>; met: boolean; level: number; newsDay: number }
    api.save.register<Saved>({
      version: 2,
      save: () => ({ day, bought: Object.fromEntries(bought), met, level, newsDay }),
      // v1 had no levels: the shop as it was is the first one
      migrations: { 1: (d) => ({ level: 1, newsDay: -1, ...(d as Omit<Saved, 'level' | 'newsDay'>) }) },
      load: (d) => {
        day = d.day
        met = d.met
        level = d.level
        newsDay = d.newsDay
        bought.clear()
        for (const [id, n] of Object.entries(d.bought)) bought.set(id, n)
      },
    })
    api.events.on('time:day', roll)
    api.events.on('session:started', () => {
      if (api.save.hasData) return
      level = 1
      newsDay = -1
    })

    const withheld = (item: string) => api.hooks.run('shop:withheld', false, { item })
    const shop: Shop = {
      keeper: () => (room.inside() ? room.keeper() : null),
      inside: () => room.inside(),
      today: () => {
        roll()
        return shelves
          .all()
          .sort((a, b) => a.order - b.order)
          .flatMap((shelf) => {
            const count = shelfCount(shelf, level)
            return count === null ? [] : [{ shelf, count }]
          })
          .map(({ shelf, count }) => {
            const pool = shelfPool(shelf, items, withheld)
            const ids = count > 0 ? pickDaily(pool, count, api.world.seed, api.time.dayIndex, shelf.id) : pool
            return {
              shelf,
              goods: ids.map((id) => ({
                id,
                price: Math.max(1, Math.round((items.get(id)?.price ?? 0) * shelf.markup)),
                left: shelf.stock > 0 ? Math.max(0, shelf.stock - (bought.get(id) ?? 0)) : Infinity,
              })),
            }
          })
          .filter((s) => s.goods.length)
      },
      buy: (actor, id) => {
        const g = shop
          .today()
          .flatMap((s) => s.goods)
          .find((x) => x.id === id)
        if (!g) return 'unknown'
        if (g.left <= 0) return 'sold_out'
        if (wallet().bells.value < g.price) return 'poor'
        if (inventory().add(actor, id, 1, { quiet: true, fresh: true }) > 0) return 'full'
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
      ask: (id) => {
        asking.value = id
        api.ui.open('shop:counter')
      },
    }
    api.services.provide('shop:counter', shop)

    // --- the stall -----------------------------------------------------------------------------
    const stalls = () => [...api.entities.query('shopStall', 'transform')]
    api.findRegistry('minimap:marks')?.register({
      id: 'shop:stall',
      color: '#d9a23c',
      icon: '🛒',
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

    const look = { skin: cfg.keeperSkin, rigScale: cfg.keeperScale, pace: cfg.keeperPace, nodEvery: cfg.keeperNods }
    let talking = false
    const players = api.entities.query('player', 'transform')

    // inside the shop: goods on the shelves, Tosha behind the counter
    const room = setupShopRoom(api, {
      shop,
      walls: cfg.wallHeight,
      sill: cfg.sill,
      version,
      look,
      follow: { gap: cfg.followGap, speed: cfg.followSpeed },
      body: { apart: cfg.keeperApart, radius: cfg.keeperRadius },
      dressing,
      showing,
      lamps: { color: cfg.lanternColor, day: cfg.lanternDay, night: cfg.lanternNight, reach: cfg.lanternReach },
      night: { ambient: cfg.nightAmbient, warm: cfg.nightWarm },
      pools: cfg.pools,
      onCounter: () => void api.ui.open('shop:counter'),
      talking: () => talking,
    })
    // the first visit of a day: Тоша tells what's new
    api.events.on('interior:changed', ({ id }) => {
      if (id !== SHOP_ROOM || newsDay === api.time.dayIndex) return
      // not over the first day's introduction (Тоша hands the kit over in a scene of her own)
      if (api.services.find('onboarding:stage')?.value !== 'done') return
      if (api.services.find('scenes:play')?.current.value) return
      newsDay = api.time.dayIndex
      news.value = true
      api.ui.open('shop:counter')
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
    // talking to Tosha is a close-up of the two of you (behind the counter inside)
    if (api.services.find('cutscene:talk')) api.services.find('cutscene:talk')?.conversation('shop:counter', () => (room.inside() ? room.keeper() : null))
    api.ui.window({
      id: 'shop:counter',
      title: 'Лавка Тоши',
      backdrop: 'clear',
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

    api.ui.window({
      id: 'shop:catalogue',
      title: 'Лавка Тоши',
      sheet: 'full',
      component: () => <Catalogue api={api} shop={shop} version={version} look={cfg.look} />,
      onBack: () => (api.ui.open('shop:counter'), true),
    })

    api.findRegistry('daily:sections')?.register({
      id: 'shop:today',
      order: 35,
      line: () => {
        const daily = shop.today().filter((s) => s.shelf.count > 0)
        const names = daily.flatMap((s) => s.goods.map((g) => t(items.get(g.id)?.name ?? g.id))).slice(0, 4)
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
          .map(
            (s) =>
              `${s.shelf.name}: ${s.goods.map((g) => `${items.get(g.id)?.name ?? g.id} ${g.price}🪙${Number.isFinite(g.left) ? ` (${g.left})` : ''}`).join(', ')}`,
          )
          .join('\n')
      },
    })
  },
})
