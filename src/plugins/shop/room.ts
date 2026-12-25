/**
 * Inside Тоша's shop: a room of its own behind the stall (floor plan: layout.ts; everything that only
 * looks — wall shelves, crates, lanterns — is data, dressing.ts). Today's goods stand on the shelves along
 * the walls and on the island in the middle — walk up to a thing and Тоша asks if you'll take it. She
 * walks along with you, a step behind and to the side; the counter at the back is where to talk to
 * her about selling and prices. Sold-out things are gone from the shelves until tomorrow.
 */
import { t, type Entity, type PluginApi, type ReadonlySignal, type RegistryView, type Services } from '@sdk'
import { wallColumn } from '@shared/roomWalls'
import { dressingAt, dressingPlace, wallIsCut, type DressingDef, type WallSide } from './dressing'
import { makeKeeper, type Keeper, type KeeperLook } from './keeper'
import { Display } from './display'
import { goodSpot, ISLAND_TOP, planShop, SHOP_D as D, SHOP_W as W, TILL_TOP, type ShopPlan } from './layout'
import { followSpot, giveWay } from './levels'
import { eveningAt, layPools, type Pool } from './pools'
import type { ShowDef } from './showing'

type Three = PluginApi['render']['three']
type Obj = InstanceType<Three['Object3D']>
type Shell = ReturnType<Services['rooms:kit']['build']>

export const SHOP_ROOM = 'shop:room'
const FLOOR = 8
/** A step this far further out (blocks), from where a conversation left one in the doorway, is leaving. */
const DOORWAY = 0.05
/** The island's whitewashed planks; the tops of the island and the till. */
const PLANKS = { material: 'house:panel', color: '#e9dfca' }
const TOP = { material: 'core:wood', color: '#d8b48a' }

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
    /** How high the room's walls are (blocks), and its windows' sills. */
    walls: number
    sill: number
    /** How Тоша keeps up with you: distance (cells) and walking speed (cells/s). */
    follow: { gap: number; speed: number }
    /** How close two bodies come, and half the room one takes by the shelves (cells). */
    body: { apart: number; radius: number }
    /** What dresses the room, and the light of its lanterns (by day and by night, how far). */
    dressing: RegistryView<DressingDef>
    /** How goods are shown. */
    showing: RegistryView<ShowDef>
    lamps: { color: string; day: number; night: number; reach: number }
    /** The room after dark (see the rooms kit), and the light painted on its floor and tops. */
    night: { ambient: number; warm: number }
    pools: { strength: number; from: number; full: number; at: Pool[]; lantern: [number, number] }
    onCounter: () => void
    /** The player has come in and stands in the room (the picture is open), and Тоша is there. */
    arrived: () => void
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
    shell = kit.build({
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

  // --- what dresses it: the things of a wall are drawn together and go with it ------------------------
  const dressed: Array<{ wall: WallSide | undefined; obj: Obj }> = []
  const lanterns: Array<{ wall: WallSide | undefined; x: number; y: number; z: number }> = []
  const lampColor = new T.Color()
  /** The shop's level it is dressed for, and what the last level leaves: it goes when the new things are drawn. */
  let dressedFor = 0
  const leaving: Obj[] = []
  const clearLeaving = () => {
    for (const obj of leaving) {
      api.render.remove(obj)
      // (what the engine already freed with the plugin has no way of its own left)
      ;(obj.userData.dispose as (() => void) | undefined)?.()
    }
    leaving.length = 0
  }
  const undress = () => {
    for (const d of dressed) leaving.push(d.obj)
    dressed.length = 0
    lanterns.length = 0
  }
  const dress = () => {
    undress()
    dressedFor = opts.shop.level()
    const p = plan()
    type Things = Parameters<PluginApi['render']['models']['still']>[0][number][]
    const by = new Map<WallSide | undefined, Things>()
    for (const def of dressingAt(opts.dressing.all(), dressedFor)) {
      const wall = def.stays ? undefined : def.wall
      const things = by.get(wall) ?? []
      by.set(wall, things)
      for (const spot of def.at) {
        const at = dressingPlace(def.wall, spot)
        const thing = { ...at, model: def.model, palette: def.palette, x: p.x0 + at.x, y: FLOOR + 1 + at.y, z: p.z0 + at.z }
        things.push(thing)
        if (def.lamp) lanterns.push({ wall, x: thing.x, y: thing.y + 0.2, z: thing.z })
      }
    }
    for (const [wall, things] of by) dressed.push({ wall, obj: api.render.add(api.render.models.still(things), { cull: true }) })
    layLight()
  }
  // the light painted on the floor and the tops: it brightens what is under it, so the wood keeps its grain
  let light: { mesh: InstanceType<Three['Mesh']>; geo: InstanceType<Three['BufferGeometry']>; mat: InstanceType<Three['MeshBasicMaterial']> } | null = null
  let lightFor = -1
  const round = document.createElement('canvas')
  round.width = round.height = 128
  const pen = round.getContext('2d')!
  const fade = pen.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (let i = 0; i <= 8; i++) {
    const k = Math.round(255 * (1 - i / 8) ** 2 * (1 + i / 4))
    fade.addColorStop(i / 8, `rgb(${k},${k},${k})`)
  }
  pen.fillStyle = fade
  pen.fillRect(0, 0, 128, 128)
  const roundTex = new T.CanvasTexture(round)
  api.onDispose(() => roundTex.dispose())
  const noLight = () => {
    if (!light) return
    api.render.remove(light.mesh)
    light.geo.dispose()
    light.mat.dispose()
    light = null
  }
  const layLight = () => {
    noLight()
    lightFor = api.render.lights.max
    const p = plan()
    const [r, k] = opts.pools.lantern
    const under: Pool[] = lightFor > 0 ? [] : lanterns.map((l) => [l.x - p.x0, l.z - p.z0, r, k])
    const m = layPools([...opts.pools.at, ...under])
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.BufferAttribute(m.position, 3))
    geo.setAttribute('uv', new T.BufferAttribute(m.uv, 2))
    geo.setAttribute('color', new T.BufferAttribute(m.color, 3))
    geo.setIndex(m.index)
    const mat = api.render.stylize(
      new T.MeshBasicMaterial({
        map: roundTex,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: T.CustomBlending,
        blendSrc: T.DstColorFactor,
        blendDst: T.OneFactor,
        blendSrcAlpha: T.ZeroFactor,
        blendDstAlpha: T.OneFactor,
      }),
    )
    const mesh = api.render.add(new T.Mesh(geo, mat), { cull: true })
    mesh.position.set(p.x0, FLOOR + 1, p.z0)
    mesh.renderOrder = 3
    mesh.visible = false
    light = { mesh, geo, mat }
  }
  const showDressing = () => {
    const cam = api.render.camera
    const yaw = cam.shotWeight > 0 ? cam.viewYaw : cam.targetYaw
    for (const d of dressed) d.obj.visible = !d.wall || !wallIsCut(d.wall, yaw)
    if (lightFor !== api.render.lights.max) layLight()
    if (light) {
      const shine = eveningAt(api.time.sunHour, opts.pools.from, opts.pools.full) * opts.pools.strength
      light.mesh.visible = shine > 0.005
      light.mat.color.set(opts.lamps.color).multiplyScalar(shine)
    }
    if (!api.render.lights.max) return
    const { day, night, reach, color } = opts.lamps
    const dark = (1 + Math.cos((api.time.sunHour / 24) * Math.PI * 2)) / 2
    lampColor.set(color)
    for (const l of lanterns) if (!l.wall || !wallIsCut(l.wall, yaw)) api.render.lights.add(l.x, l.y, l.z, lampColor, day + (night - day) * dark, reach)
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
    goods.slice(0, slots.length).forEach((good, i) => {
      if (good.left <= 0) return
      const c = slots[i]!
      shown.set(`${c.x},${c.z}`, good.id)
      const at = goodSpot(p, c)
      out.push({ good, at: { ...at, y: FLOOR + 1 + at.y } })
    })
    void goodsView.show(out)
  }

  // --- Тоша behind the counter ------------------------------------------------------------------------
  let tosha: Keeper | null = null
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
  /** How far out (z) one goes through the door; a conversation may have left the player in the doorway, which is not leaving. */
  let leaveAt = -Infinity
  api.systems.add({
    id: 'shopRoom',
    phase: 'render',
    before: ['scenes:gesture', 'faces:faces'],
    run: ({ dt }) => {
      if (!inside()) return
      clearLeaving()
      if (shownVersion !== opts.version.value) display()
      // grown while you are inside: what the new level brings is put up at once
      if (dressedFor !== opts.shop.level()) dress()
      showDressing()
      if (!tosha) {
        tosha = makeKeeper(api, opts.look)
        const keeper = tosha.obj
        // she greets you by the door
        const k = plan().door
        keeper.position.set(k.x + 1.5, FLOOR + 1, k.z - 1)
        goal.x = keeper.position.x
        goal.z = keeper.position.z
        group.add(keeper)
      }
      if (!met && !api.interiors.changing) {
        met = true
        opts.arrived()
      }
      const keeper = tosha.obj
      for (const pl of players) {
        // walk along: to a spot a little behind and beside the player, when they've moved off
        const spot = followSpot(pl.transform, free, opts.follow.gap, goal)
        const gx = goal.x - keeper.position.x
        const gz = goal.z - keeper.position.z
        const far = Math.hypot(gx, gz)
        const near = Math.hypot(pl.transform.x - keeper.position.x, pl.transform.z - keeper.position.z)
        const walking = spot && far > 0.15 && near > opts.follow.gap * 0.7 && !inScene()
        if (walking) {
          const step = Math.min(far, opts.follow.speed * dt)
          const nx = keeper.position.x + (gx / far) * step
          const nz = keeper.position.z + (gz / far) * step
          // around the shelves, not through them
          if (room(nx, keeper.position.z)) keeper.position.x = nx
          if (room(keeper.position.x, nz)) keeper.position.z = nz
        }
        const to = Math.atan2(pl.transform.x - keeper.position.x, pl.transform.z - keeper.position.z)
        const face = walking ? Math.atan2(gx, gz) : (api.services.find('cutscene:talk')?.cheat(to) ?? to)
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
    clearLeaving()
    noLight()
    group.visible = false
    clearDisplay()
    tosha?.remove()
    tosha = null
    met = false
  }
  api.events.on('interior:changed', ({ id }) => {
    if (id !== SHOP_ROOM) return leave()
    show()
  })
  api.events.on('session:started', () => {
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
      return `${t('Купить')}: ${t(api.registry('items').get(id)?.name ?? id)} · ${priceOf(id)?.price ?? '?'} 🪙`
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
