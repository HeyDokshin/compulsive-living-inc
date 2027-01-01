/**
 * Inside Тоша's shop: a room of its own behind the stall (floor plan: layout.ts; everything that only
 * looks — wall shelves, crates, lanterns — is data, content/shop/rooms.dressing.json5). Today's goods stand on the shelves along
 * the walls and on the island in the middle — walk up to a thing and Тоша asks if you'll take it. She
 * walks along with you, a step behind and to the side, comes round the counters when called from across the
 * room, and goes behind the till when you stand before it: there you talk about selling and prices. Sold-out
 * things are gone from the shelves until tomorrow.
 */
import { t, type Entity, type PluginApi, type ReadonlySignal, type RegistryView, type Services } from '@sdk'
import { makeKeeper, type Keeper, type KeeperLook } from '@shared/keeper'
import { wallColumn } from '@shared/roomWalls'
import { Display } from './display'
import {
  goodSpot,
  heightsOf,
  ISLAND_TOP,
  planShop,
  post,
  reaches,
  SHOP_TOPS,
  SHOP_D as D,
  SHOP_W as W,
  TILL_TOP,
  type Cell,
  type Heights,
  type ShopPlan,
} from './layout'
import { followSpot, giveWay, wayTo, type Spot } from './levels'
import type { ShowDef } from './showing'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Kit = Services['rooms:kit']
type Shell = ReturnType<Kit['build']>
type RoomDressing = NonNullable<Parameters<Kit['build']>[0]['dressing']>

export const SHOP_ROOM = 'shop:room'
const FLOOR = 8
/** A step this far further out (blocks), from where a conversation left one in the doorway, is leaving. */
const DOORWAY = 0.05
/** Within so many of the gaps she follows at she is beside them. */
const BESIDE = 1.25
/** …and the cell she comes to is so much nearer (blocks). */
const ARRIVED = 0.1
/** So near to her place behind the till she is at it (blocks): right across from them, the camera looks along the till at both. */
const AT_POST = 0.02
/** …and the middle of the cell it is in is no further from it than this. */
const POST_CELL = 0.75
/** The island's whitewashed planks; the tops of the island and the till. */
const PLANKS = { material: 'house:panel', color: '#e9dfca' }
const TOP = { material: 'core:wood', color: '#d8b48a' }

export interface ShopRoom {
  /** Into the shop (from the stall). */
  enter(actor: Entity): void
  /** Тоша inside (for the conversation's close-up), while the shop is shown. */
  keeper(): Obj | null
  /** …once she is where they talk: beside the player, or behind the till they stand at. */
  beside(): Obj | null
  inside(): boolean
  /** How high what stands at a cell reaches (blocks over the floor). */
  reaches(x: number, z: number): number | undefined
}

export function setupShopRoom(
  api: PluginApi,
  opts: {
    shop: Services['shop:counter']
    version: ReadonlySignal<number>
    look: KeeperLook
    /** How high the room's walls are (blocks), and its windows' sills. */
    walls: number
    sill: number
    /** How Тоша keeps up with you: distance (cells) and walking speed (cells/s). */
    follow: { gap: number; speed: number }
    /** Called from across the shop she comes at this speed (cells/s); the talk waits for her so long at the most (s). */
    come: { speed: number; within: number }
    /** How close two bodies come, and half the room one takes by the shelves (cells). */
    body: { apart: number; radius: number; patience: number }
    /** The light of its lanterns, and the pools of it over the island and the aisles. */
    light: RoomDressing['light']
    pools: RoomDressing['pools']
    /** How goods are shown. */
    showing: RegistryView<ShowDef>
    /** The room after dark (see the rooms kit). */
    night: { ambient: number; warm: number }
    onCounter: () => void
    /** The player has come in and stands in the room (the picture is open), and Тоша is there. */
    arrived: () => void
    /** Тоша is talking (she nods). */
    talking: () => boolean
    /** The player has called her: her window is open. */
    called: () => boolean
  },
): ShopRoom {
  const T = api.render.three
  api.interiors.define(SHOP_ROOM, { name: 'Лавка Тоши', icon: '🛍️' })
  const inside = () => api.interiors.current === SHOP_ROOM
  const makePlan = () => {
    const a = api.interiors.area(SHOP_ROOM)
    return planShop(a.x + Math.floor((a.w - W) / 2), a.z + Math.floor((a.d - D) / 2))
  }
  // the room lies where its number puts it: worked out again for each visit and each island, kept in between
  let planned: ShopPlan | null = null
  const plan = () => (planned ??= makePlan())
  /** How high what stands in it reaches, by what is on show. */
  let heights: Heights | null = null
  const unplanned = () => void (planned = heights = null)
  api.events.on('interior:changed', unplanned)
  api.events.on('session:started', unplanned)

  // --- the room: invisible blocks, the shell, the shelves and the counter ---------------------------
  let shell: Shell | null = null
  /** The shop's level it is dressed for. */
  let dressedFor = 0
  const build = () => {
    const p = plan()
    const w = api.world
    for (let z = p.z0; z < p.z0 + D; z++)
      for (let x = p.x0; x < p.x0 + W; x++) {
        w.setBlock(x, FLOOR, z, 'shop:floor')
        // the door's cell stays open: stepping into it is the way out
        const door = x === p.door.x && z === p.door.z
        const ring = !door && (x === p.x0 || z === p.z0 || x === p.x0 + W - 1 || z === p.z0 + D - 1)
        // (a rebuild in the same world, e.g. at a new level, leaves nothing of the old walls or doorway)
        if (ring || door) wallColumn(w, x, z, FLOOR + 1, opts.walls, door ? null : 'shop:wall')
      }
    // (islands remember the room's blocks: furniture that stood elsewhere before is cleared)
    const solid = new Set([...p.shelves, ...p.tables, ...p.counter, ...p.props].map((c) => `${c.x},${c.z}`))
    for (let z = p.z0 + 1; z < p.z0 + D - 1; z++)
      for (let x = p.x0 + 1; x < p.x0 + W - 1; x++) {
        if (solid.has(`${x},${z}`)) w.setBlock(x, FLOOR + 1, z, 'shop:fixture')
        else if (w.getBlock(x, FLOOR + 1, z) === 'shop:fixture') w.setBlock(x, FLOOR + 1, z, 'air')
      }
    shell?.dispose()
    shell = null
    const kit = api.services.find('rooms:kit')
    if (!kit) return
    dressedFor = opts.shop.level()
    shell = kit.build({
      dressing: { set: SHOP_ROOM, level: dressedFor, light: opts.light, pools: opts.pools, tops: SHOP_TOPS },
      box: { x0: p.x0, z0: p.z0, w: W, d: D },
      floorY: FLOOR + 1,
      night: opts.night,
      height: opts.walls,
      sill: opts.sill,
      doors: [p.door],
      windows: [p.z0 + D - 4, p.z0 + D - 3].flatMap((z) => [
        { x: p.x0, z },
        { x: p.x0 + W - 1, z },
      ]),
      look: {
        wall: { material: 'house:panel', color: '#cfa06c' },
        wainscot: { material: 'house:panel', color: '#ad7d4e', height: opts.sill },
        floor: { material: 'house:parquet', color: '#d6a674' },
        trim: { material: 'core:wood', color: '#ad8a68' },
        door: { material: 'core:wood', color: '#b9794f' },
        curtain: { material: 'house:curtain', color: '#ecd9b8' },
        mat: { material: 'house:doormat', color: '#d9b487' },
      },
      builtIns: [
        { cells: p.tables, body: PLANKS, top: TOP, height: ISLAND_TOP },
        { cells: p.counter, body: { material: 'house:panel', color: '#b5824f' }, top: TOP, height: TILL_TOP },
      ],
    })
  }

  // --- the goods on display ------------------------------------------------------------------------
  const group = api.render.add(new T.Group(), { cull: true })
  group.visible = false
  const goodsView = new Display(api, opts.showing)
  group.add(goodsView.object)
  /** What stands in each display cell (`x,z` → item id). */
  const shown = new Map<string, string>()
  let shownVersion = -1
  const clearDisplay = () => {
    goodsView.clear()
    shown.clear()
  }
  const display = () => {
    shown.clear()
    shownVersion = opts.version.value
    const p = plan()
    const slots = [...p.shelves, ...p.tables]
    // every good keeps its place all day: a sold-out one leaves its spot empty
    const goods = opts.shop.today().flatMap((s) => s.goods)
    const out: Parameters<Display['show']>[0][number][] = []
    const cells: Cell[] = []
    goods.slice(0, slots.length).forEach((good, i) => {
      if (good.left <= 0) return
      const c = slots[i]!
      shown.set(`${c.x},${c.z}`, good.id)
      const at = goodSpot(p, c)
      out.push({ good, at: { ...at, y: FLOOR + 1 + at.y } })
      cells.push(c)
    })
    void goodsView.show(out).then((bulks) => {
      if (bulks) heights = heightsOf(p, (c) => bulks[cells.indexOf(c)])
    })
  }

  // --- Тоша behind the counter ------------------------------------------------------------------------
  let tosha: Keeper | null = null
  /** What is pointed at when it is at her. */
  let self: Entity | null = null
  const gone = () => {
    for (const e of [...api.entities.query('shopKeeper')]) api.entities.despawn(e)
    self = null
  }
  /** This visit's player was told in (`arrived`). */
  let met = false
  const players = api.entities.query('player', 'transform')
  /** Where she walks to (kept between frames, no allocation). */
  const goal = { x: 0, z: 0 }
  const blocked = (x: number, z: number) => api.world.getBlock(x, FLOOR + 1, z) !== api.world.AIR
  const free = (x: number, z: number) => {
    const p = plan()
    return x > p.x0 && z > p.z0 && x < p.x0 + W - 1 && z < p.z0 + D - 1 && !blocked(x, z)
  }
  /** Does a body fit with its middle there (clear of the shelves and the walls)? */
  const room = (x: number, z: number) => {
    const r = opts.body.radius
    return (
      free(Math.floor(x - r), Math.floor(z - r)) &&
      free(Math.floor(x + r), Math.floor(z - r)) &&
      free(Math.floor(x - r), Math.floor(z + r)) &&
      free(Math.floor(x + r), Math.floor(z + r))
    )
  }
  // in a scene or a conversation she stays put: they set where the two stand, and the player would back off from her for ever
  const inScene = () => !!api.services.find('scenes:play')?.current.value || api.services.find('cutscene:talk')?.active
  /** The way she walks by, cell by cell, to whom it is (their cell), and how long the talk has waited for her (s). */
  let way: Spot[] | null = null
  const wayFor = { x: NaN, z: NaN }
  let waited = 0
  /** Her place behind the till, when they stand before it. */
  const serves = { x: 0, z: 0 }
  /** She is where they talk: across the till from them, else as near as they keep each other company. */
  const there = (k: Spot, p: Spot) =>
    post(plan(), p, serves) ? Math.hypot(serves.x - k.x, serves.z - k.z) <= AT_POST : Math.hypot(p.x - k.x, p.z - k.z) <= opts.follow.gap * BESIDE
  /** How far out (z) one goes through the door; a conversation may have left the player in the doorway, which is not leaving. */
  let leaveAt = -Infinity
  api.systems.add({
    id: 'shopRoom',
    phase: 'render',
    before: ['faces:faces'],
    run: ({ dt }) => {
      if (!inside()) return
      if (shownVersion !== opts.version.value) display()
      // grown while you are inside: what the new level brings is put up at once
      if (dressedFor !== opts.shop.level()) shell?.dress((dressedFor = opts.shop.level()))
      if (!tosha) {
        tosha = makeKeeper(api, opts.look)
        const keeper = tosha.obj
        // she greets you by the door
        const k = plan().door
        keeper.position.set(k.x + 1.5, FLOOR + 1, k.z - 1)
        goal.x = keeper.position.x
        goal.z = keeper.position.z
        group.add(keeper)
        self = api.entities.spawn({ transform: { x: k.x + 1.5, y: FLOOR + 1, z: k.z - 1, rotY: 0 }, placed: true, shopKeeper: {} })
      }
      if (!met && !api.interiors.changing) {
        met = true
        opts.arrived()
      }
      const keeper = tosha.obj
      for (const pl of players) {
        const at = pl.transform
        const called = opts.called()
        const tills = post(plan(), at, serves)
        const nearby = there(keeper.position, at)
        waited = called && !nearby ? waited + dt : 0
        // not where she should be, she goes there round the counters (called, she hurries)
        const u = Math.floor(at.x)
        const v = Math.floor(at.z)
        if (nearby || inScene()) way = null
        else if (!way || wayFor.x !== u || wayFor.z !== v) {
          wayFor.x = u
          wayFor.z = v
          const past = (x: number, z: number) => free(x, z) && (x !== u || z !== v)
          way =
            (tills
              ? wayTo(keeper.position, serves, past, 0, POST_CELL)
              : wayTo(keeper.position, at, past, opts.body.apart, opts.follow.gap * BESIDE - ARRIVED)) ?? []
        }
        const speed = called ? opts.come.speed : opts.follow.speed
        if (way?.[0] && Math.hypot(way[0].x + 0.5 - keeper.position.x, way[0].z + 0.5 - keeper.position.z) < speed * dt) way.shift()
        const next = way?.[0]
        if (next) {
          goal.x = next.x + 0.5
          goal.z = next.z + 0.5
        } else if (tills) {
          goal.x = serves.x
          goal.z = serves.z
        }
        // …else she walks along: to a spot a little behind and beside the player, when they've moved off
        const spot = !!next || tills || followSpot(at, free, opts.follow.gap, goal)
        const gx = goal.x - keeper.position.x
        const gz = goal.z - keeper.position.z
        const far = Math.hypot(gx, gz)
        const near = Math.hypot(at.x - keeper.position.x, at.z - keeper.position.z)
        const walking = spot && (!!next || (tills ? far > AT_POST : far > 0.15 && near > opts.follow.gap * 0.7)) && !inScene()
        if (walking) {
          const step = Math.min(far, speed * dt)
          const nx = keeper.position.x + (gx / far) * step
          const nz = keeper.position.z + (gz / far) * step
          // around the shelves, not through them
          if (room(nx, keeper.position.z)) keeper.position.x = nx
          if (room(keeper.position.x, nz)) keeper.position.z = nz
        }
        const talk = api.services.find('cutscene:talk')
        const to = Math.atan2(pl.transform.x - keeper.position.x, pl.transform.z - keeper.position.z)
        const face = walking ? Math.atan2(gx, gz) : talk?.with(keeper) ? talk.cheat(to) : to
        const d = Math.atan2(Math.sin(face - keeper.rotation.y), Math.cos(face - keeper.rotation.y))
        keeper.rotation.y += d * Math.min(1, dt * 6)
        // out through the door
        const door = plan().door
        const inDoor = Math.floor(pl.transform.x) === door.x && Math.floor(pl.transform.z) === door.z
        if (!inDoor) leaveAt = door.z
        else if (inScene()) leaveAt = pl.transform.z + DOORWAY
        if (inDoor && !api.interiors.changing && pl.transform.z >= leaveAt) {
          api.interiors.exit(pl)
          api.audio.play('ui:close')
        }
        break
      }
      if (self?.transform) {
        self.transform.x = keeper.position.x
        self.transform.z = keeper.position.z
      }
      tosha.update(dt, opts.talking())
    },
  })
  // nobody walks through anybody: she steps aside, and where there's nowhere to step the player is held off;
  // leaning on her for a while they squeeze past (the way behind the till is one cell wide), until the two are apart
  let leaning = 0
  api.systems.add({
    id: 'shopKeeperBody',
    phase: 'postUpdate',
    run: ({ dt }) => {
      if (!tosha || !inside() || inScene()) return
      const keeper = tosha.obj
      const { apart, patience } = opts.body
      for (const pl of players) {
        if (giveWay(keeper.position, pl.transform, apart, room)) leaning = 0
        else if ((leaning += dt) < patience) giveWay(pl.transform, keeper.position, apart, room)
        break
      }
    },
  })
  const show = () => {
    build()
    group.visible = true
    display()
  }
  /** Just inside the door, facing the room. */
  const entry = () => {
    const d = plan().door
    return { x: d.x + 0.5, y: FLOOR + 1, z: d.z - 0.5, rotY: Math.PI }
  }
  const leave = () => {
    shell?.dispose()
    shell = null
    group.visible = false
    clearDisplay()
    tosha?.remove()
    tosha = null
    gone()
    met = false
    leaning = 0
  }
  api.events.on('interior:changed', ({ id }) => {
    if (id !== SHOP_ROOM) return leave()
    show()
  })
  api.events.on('session:started', () => {
    // (one of a save made in here; she is put there anew)
    gone()
    if (!inside()) return
    show()
    met = true // (they were here already)
    // saved where furniture stands now: back to the door
    for (const pl of players) if (blocked(Math.floor(pl.transform.x), Math.floor(pl.transform.z))) Object.assign(pl.transform, entry())
  })
  api.onDispose(leave)

  // --- buying from the shelves, talking at the counter --------------------------------------------------
  const interactions = api.registry('interactions')
  const goodAt = (ctx: { x: number; z: number }) => (inside() ? shown.get(`${ctx.x},${ctx.z}`) : undefined)
  const priceOf = (id: string) =>
    opts.shop
      .today()
      .flatMap((s) => s.goods)
      .find((g) => g.id === id)
  interactions.register({
    id: 'shop:buy',
    priority: 65,
    anim: 'none',
    label: (ctx) => {
      const id = goodAt(ctx)!
      return `${t('Купить')}: ${opts.shop.nameOf(id)} · ${priceOf(id)?.price ?? '?'} 🪙`
    },
    when: (ctx) => !!goodAt(ctx),
    // Тоша names the price and asks; it's bought only on a yes
    run: (ctx) => opts.shop.ask(goodAt(ctx)!),
  })
  interactions.register({
    id: 'shop:counter_talk',
    priority: 64,
    anim: 'none',
    sound: 'ui:open',
    label: 'Поговорить с Тошей',
    when: (ctx) => inside() && plan().counter.some((c) => c.x === ctx.x && c.z === ctx.z),
    run: () => opts.onCounter(),
  })

  // …and wherever she stands: she hears it from any place in her shop (walked up to, she would walk on)
  interactions.register({
    id: 'shop:tosha_talk',
    entity: 'shopKeeper',
    priority: 64,
    anim: 'none',
    sound: 'ui:open',
    label: 'Поговорить с Тошей',
    reach: W + D,
    when: () => inside(),
    run: () => opts.onCounter(),
  })

  return {
    enter(actor) {
      api.interiors.enter(SHOP_ROOM, actor, entry())
    },
    keeper: () => tosha?.obj ?? null,
    beside: () => {
      const p = api.entities.player()?.transform
      return tosha && p && (waited > opts.come.within || there(tosha.obj.position, p)) ? tosha.obj : null
    },
    inside,
    reaches: (x, z) => reaches(plan(), (heights ??= heightsOf(plan())), x, z),
  }
}
