/**
 * Inside Тоша's shop: a room of its own behind the stall (floor plan: layout.ts; everything that only
 * looks — wall shelves, crates, lanterns — is data, dressing.ts). Today's goods stand on the shelves along
 * the walls and on the island in the middle — walk up to a thing and Тоша asks if you'll take it. She
 * walks along with you, a step behind and to the side; the counter at the back is where to talk to
 * her about selling and prices. Sold-out things are gone from the shelves until tomorrow.
 */
import type { Entity, PluginApi, ReadonlySignal, RegistryView, Services } from '@sdk'
import { dressingPlace, wallIsCut, type DressingDef, type WallSide } from './dressing'
import { makeKeeper, type Keeper, type KeeperLook } from './keeper'
import { planShop, SHOP_D as D, SHOP_W as W, type ShopPlan } from './layout'
import { followSpot, giveWay } from './levels'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Shell = ReturnType<Services['rooms:kit']['build']>

export const SHOP_ROOM = 'shop:room'
const FLOOR = 8
const WALLS = 4
const COUNTER_TOP = 1.05
const SHELF_TOP = 1
const TABLE_TOP = 0.9

export interface ShopRoom {
  /** Into the shop (from the stall). */
  enter(actor: Entity): void
  /** Тоша inside (for the conversation's close-up), while the shop is shown. */
  keeper(): Obj | null
  inside(): boolean
}

export function setupShopRoom(
  api: PluginApi,
  opts: {
    shop: Services['shop:counter']
    version: ReadonlySignal<number>
    look: KeeperLook
    /** How Тоша keeps up with you: distance (cells) and walking speed (cells/s). */
    follow: { gap: number; speed: number }
    /** How close two bodies come, and half the room one takes by the shelves (cells). */
    body: { apart: number; radius: number }
    /** What dresses the room, and the light of its lanterns (by day and by night, how far). */
    dressing: RegistryView<DressingDef>
    lamps: { color: string; day: number; night: number; reach: number }
    onCounter: () => void
    /** Тоша is talking (she nods). */
    talking: () => boolean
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
  api.events.on('interior:changed', () => void (planned = null))
  api.events.on('session:started', () => void (planned = null))

  // --- the room: invisible blocks, the shell, the shelves and the counter ---------------------------
  let shell: Shell | null = null
  const build = () => {
    const p = plan()
    const w = api.world
    for (let z = p.z0; z < p.z0 + D; z++)
      for (let x = p.x0; x < p.x0 + W; x++) {
        w.setBlock(x, FLOOR, z, 'shop:floor')
        // the door's cell stays open: stepping into it is the way out
        const door = x === p.door.x && z === p.door.z
        const ring = !door && (x === p.x0 || z === p.z0 || x === p.x0 + W - 1 || z === p.z0 + D - 1)
        // (islands saved before this had a wall there too: cleared)
        if (ring || door) for (let y = FLOOR + 1; y <= FLOOR + WALLS; y++) w.setBlock(x, y, z, door ? 'air' : 'shop:wall')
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
    if (!api.services.has('rooms:kit')) return
    shell = api.services.get('rooms:kit').build({
      box: { x0: p.x0, z0: p.z0, w: W, d: D },
      floorY: FLOOR + 1,
      height: WALLS,
      doors: [p.door],
      windows: [
        { x: p.x0, z: p.z0 + D - 3 },
        { x: p.x0 + W - 1, z: p.z0 + D - 3 },
      ],
      look: {
        wall: { material: 'house:panel', color: '#efcfa2' },
        wainscot: { material: 'house:panel', color: '#bd8556', height: 1.1 },
        floor: { material: 'core:planks', color: '#fff0dc' },
        trim: { material: 'core:wood', color: '#c4926a' },
        door: { material: 'core:wood', color: '#d98f6a' },
        curtain: { material: 'house:curtain', color: '#e8b08c' },
        mat: { material: 'house:doormat', color: '#e8c39a' },
      },
      builtIns: [
        { cells: p.shelves, body: { material: 'house:panel', color: '#cf9a68' }, top: { material: 'core:wood', color: '#ffe6c4' }, height: SHELF_TOP },
        { cells: p.tables, body: { material: 'house:panel', color: '#a9bd90' }, top: { material: 'core:wood', color: '#ffe6c4' }, height: TABLE_TOP },
        { cells: p.counter, body: { material: 'house:panel', color: '#b06e4c' }, top: { material: 'core:wood', color: '#dba56c' }, height: COUNTER_TOP },
      ],
    })
  }

  // --- what dresses it: rows of one thing are one draw; a wall's things go with the wall ----------------
  const dressed: Array<{ wall: WallSide | undefined; obj: Obj }> = []
  const lanterns: Array<{ wall: WallSide | undefined; x: number; y: number; z: number }> = []
  const lampColor = new T.Color()
  const undress = () => {
    for (const d of dressed) {
      d.obj.removeFromParent()
      ;(d.obj.userData.dispose as () => void)()
    }
    dressed.length = 0
    lanterns.length = 0
  }
  const dress = () => {
    undress()
    const p = plan()
    for (const def of opts.dressing.all()) {
      const places = def.at.map((spot) => {
        const at = dressingPlace(def.wall, spot)
        return { ...at, x: p.x0 + at.x, y: FLOOR + 1 + at.y, z: p.z0 + at.z }
      })
      const obj = api.render.add(api.render.instanced(def.model, places, { palette: def.palette }))
      dressed.push({ wall: def.wall, obj })
      if (def.lamp) for (const at of places) lanterns.push({ wall: def.wall, x: at.x, y: at.y + 0.2, z: at.z })
    }
  }
  const showDressing = () => {
    const cam = api.render.camera
    const yaw = cam.shotWeight > 0 ? cam.viewYaw : cam.targetYaw
    for (const d of dressed) d.obj.visible = !d.wall || !wallIsCut(d.wall, yaw)
    if (!api.render.lampLights) return
    const { day, night, reach, color } = opts.lamps
    const dark = (1 + Math.cos((api.time.hour / 24) * Math.PI * 2)) / 2
    lampColor.set(color)
    for (const l of lanterns) if (!l.wall || !wallIsCut(l.wall, yaw)) api.render.lamp(l.x, l.y, l.z, lampColor, day + (night - day) * dark, reach)
  }

  // --- the goods on display ------------------------------------------------------------------------
  const group = api.render.add(new T.Group())
  group.visible = false
  /** What stands in each display cell (`x,z` → item id). */
  const shown = new Map<string, string>()
  let shownVersion = -1
  /** Icon sprites of things without a model (their materials and textures are ours to free). */
  const icons: Array<InstanceType<Three['SpriteMaterial']>> = []
  /** Bumped each time the display is rebuilt: an icon that comes in late for an old one is dropped. */
  let generation = 0
  const clearDisplay = () => {
    generation++
    group.clear()
    shown.clear()
    for (const m of icons) {
      m.map?.dispose()
      m.dispose()
    }
    icons.length = 0
  }
  const display = () => {
    clearDisplay()
    shownVersion = opts.version.value
    const p = plan()
    const slots = [...p.shelves, ...p.tables]
    // every good keeps its place all day: a sold-out one leaves its spot empty
    const goods = opts.shop.today().flatMap((s) => s.goods)
    const items = api.registry('items')
    goods.slice(0, slots.length).forEach((g, i) => {
      if (g.left <= 0) return
      const c = slots[i]!
      const top = FLOOR + 1 + (p.tables.includes(c) ? TABLE_TOP : SHELF_TOP)
      shown.set(`${c.x},${c.z}`, g.id)
      const def = items.get(g.id)
      const holder = new T.Group()
      holder.position.set(c.x + 0.5, top, c.z + 0.5)
      // turned to the middle of the room, a little each way
      holder.rotation.y = Math.atan2(p.x0 + W / 2 - c.x, p.z0 + D / 2 - c.z) + Math.sin(i * 2.3) * 0.25
      if (def?.model) holder.add(api.render.voxelModel(def.model, { palette: def.palette }))
      else {
        // no model (a wallpaper, a floor): its icon on a little stand
        const gen = generation
        void api.ui.itemIcon(g.id).then((url) => {
          if (gen !== generation) return
          const tex = new T.TextureLoader().load(url)
          tex.colorSpace = T.SRGBColorSpace
          const mat = new T.SpriteMaterial({ map: tex })
          icons.push(mat)
          const sprite = new T.Sprite(mat)
          sprite.scale.setScalar(0.6)
          sprite.position.y = 0.35
          holder.add(sprite)
        })
      }
      group.add(holder)
    })
  }

  // --- Тоша behind the counter ------------------------------------------------------------------------
  let tosha: Keeper | null = null
  const players = api.entities.world.with('player', 'transform')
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
  const inScene = () => api.services.has('scenes:play') && api.services.get('scenes:play').current.value !== null
  api.systems.add({
    id: 'shopRoom',
    phase: 'render',
    run: ({ dt }) => {
      if (!inside()) return
      if (shownVersion !== opts.version.value) display()
      showDressing()
      if (!tosha) {
        tosha = makeKeeper(api, opts.look)
        const keeper = tosha.obj
        // she greets you by the door
        const k = plan().door
        keeper.position.set(k.x + 1.5, FLOOR + 1, k.z - 1)
        goal.x = keeper.position.x
        goal.z = keeper.position.z
        group.parent?.add(keeper)
      }
      const keeper = tosha.obj
      for (const pl of players) {
        // walk along: to a spot a little behind and beside the player, when they've moved off
        const spot = followSpot(pl.transform, free, opts.follow.gap, goal)
        const gx = goal.x - keeper.position.x
        const gz = goal.z - keeper.position.z
        const far = Math.hypot(gx, gz)
        const near = Math.hypot(pl.transform.x - keeper.position.x, pl.transform.z - keeper.position.z)
        // in a scene she stays put: the scene sets where the two stand
        const walking = spot && far > 0.15 && near > opts.follow.gap * 0.7 && !inScene()
        if (walking) {
          const step = Math.min(far, opts.follow.speed * dt)
          const nx = keeper.position.x + (gx / far) * step
          const nz = keeper.position.z + (gz / far) * step
          // around the shelves, not through them
          if (room(nx, keeper.position.z)) keeper.position.x = nx
          if (room(keeper.position.x, nz)) keeper.position.z = nz
        }
        const face = walking ? Math.atan2(gx, gz) : Math.atan2(pl.transform.x - keeper.position.x, pl.transform.z - keeper.position.z)
        const d = Math.atan2(Math.sin(face - keeper.rotation.y), Math.cos(face - keeper.rotation.y))
        keeper.rotation.y += d * Math.min(1, dt * 6)
        // out through the door
        const door = plan().door
        if (!api.interiors.changing && Math.floor(pl.transform.x) === door.x && Math.floor(pl.transform.z) === door.z) {
          api.interiors.exit(pl)
          api.audio.play('ui:close')
        }
        break
      }
      tosha.update(dt, opts.talking())
    },
  })
  // nobody walks through anybody: she steps aside, and where there's nowhere to step the player is held off
  api.systems.add({
    id: 'shopKeeperBody',
    phase: 'postUpdate',
    run: () => {
      if (!tosha || !inside() || inScene()) return
      const keeper = tosha.obj
      for (const pl of players) {
        if (!giveWay(keeper.position, pl.transform, opts.body.apart, room)) giveWay(pl.transform, keeper.position, opts.body.apart, room)
        break
      }
    },
  })
  const show = () => {
    build()
    dress()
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
    undress()
    group.visible = false
    clearDisplay()
    tosha?.remove()
    tosha = null
  }
  api.events.on('interior:changed', ({ id }) => {
    if (id !== SHOP_ROOM) return leave()
    show()
  })
  api.events.on('session:started', () => {
    if (!inside()) return
    show()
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
      return `Купить: ${api.registry('items').get(id)?.name ?? id} · ${priceOf(id)?.price ?? '?'} 🪙`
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

  return {
    enter(actor) {
      api.interiors.enter(SHOP_ROOM, actor, entry())
    },
    keeper: () => tosha?.obj ?? null,
    inside,
  }
}
