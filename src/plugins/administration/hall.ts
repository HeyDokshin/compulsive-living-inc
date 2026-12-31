/**
 * Inside the island office (floor plan: layout.ts; what only looks — archives, shelves, sketches, lamps — is data,
 * content/administration/rooms.dressing.json5, and grows with the office's level). Капа sits behind the desk (keeper.ts);
 * the map over her and the island on the table are of the real one (miniature.ts).
 */
import { t, type Entity, type PluginApi, type Services } from '@sdk'
import { wallColumn } from '@shared/roomWalls'
import { overDesk } from '@shared/seatedKeeper'
import type { HallConfig } from './config'
import { seatKapa } from './keeper'
import { cellKey, deskShot, HALL_D as D, HALL_TOPS, HALL_W as W, isOneOf, planHall, type DeskShot, type HallPlan } from './layout'
import { makeMiniature } from './miniature'

type Obj = InstanceType<PluginApi['render']['three']['Object3D']>
type Shell = ReturnType<Services['rooms:kit']['build']>

export const HALL = 'administration:hall'
const VOXEL = 1 / 16
const TURN = Math.PI * 2
/** Where the map hangs over the floor, the clock on the west wall (from the corner), the island's sea on the table, the card on the desk. */
const MAP_Y = 1.72
const CLOCK = { z: 2.5, y: 2 }
/** The time drawn on the clock's face as it is modelled (hours). */
const CLOCK_SHOWS = 10.1667
const TABLE_TOP = 11 * VOXEL
const DESK_TOP = 13.45 * VOXEL
/** Her card while she is out: between her nameplate and the bell. */
const CARD = { x: 7.65, z: 2.8, size: 0.84 }
/** The ink's bottom, from the middle of the desk's top. */
const INK = { x: -8.4 * VOXEL, y: 0.4 * VOXEL, z: 0.8 * VOXEL }

export interface Hall {
  enter(actor: Entity): void
  inside(): boolean
  /** Капа at her desk (for the close-up), or null: not in the room, or she is out. */
  kapa(): Entity | null
  /** The close-up of a talk with her: from before the desk, past the player's shoulder, with room for the papers. */
  frame(shot: DeskShot, aspect: number): void
}

export function setupHall(
  api: PluginApi,
  cfg: HallConfig,
  opts: {
    level: () => number
    /** The office's window; `tab`: opened at the shelves, not in a talk with Капа. */
    open: (tab?: 'catalog') => void
    hasCatalog: () => boolean
  },
): Hall {
  const T = api.render.three
  api.interiors.define(HALL, { name: 'ad.title', icon: '🏛', echo: 0.12, zoom: cfg.zoom })
  const inside = () => api.interiors.current === HALL
  const keeper = seatKapa(api, cfg)
  const players = api.entities.query('player', 'transform')
  const Y = cfg.floorY + 1

  let plan: HallPlan | null = null
  let shell: Shell | null = null
  /** The office's level the room is furnished for. */
  let furnished = 0

  // --- what moves or shows the island ----------------------------------------------------------------
  const group = api.render.add(new T.Group(), { cull: true })
  group.visible = false
  const small = makeMiniature(api, cfg)
  group.add(small.map, small.model)
  let chair: Obj | null = null
  let clock: Obj | null = null
  let card: Obj | null = null
  let quill: Obj | null = null
  let seat: Obj | undefined
  const hands: Array<{ obj: Obj; rest: number; per: number }> = []
  const stand = (id: string, x: number, y: number, z: number, rotY = 0): Obj => {
    const obj = api.render.models.voxel(id)
    obj.position.set(x, y, z)
    obj.rotation.y = rotY
    group.add(obj)
    return obj
  }
  const furnish = (p: HallPlan) => {
    small.map.position.set(p.x0 + W / 2, Y + MAP_Y, p.z0 + 1 + 0.7 * VOXEL)
    small.model.position.set(p.model.x, Y + TABLE_TOP + 0.01, p.model.z)
    small.refresh()
    chair = stand('administration:armchair', p.seat.x, Y, p.seat.z - 0.1)
    clock = stand('decor:wall_clock', p.x0 + 1 + 0.55, Y + CLOCK.y, p.z0 + CLOCK.z, Math.PI / 2)
    card = stand('administration:away', p.x0 + CARD.x, Y + DESK_TOP, p.z0 + CARD.z)
    card.scale.multiplyScalar(CARD.size)
    card.visible = false
    quill = stand('administration:quill', p.x0 + W / 2 + INK.x, Y + DESK_TOP + INK.y, p.z0 + 2.5 + INK.z)
    quill.rotation.set(-0.1, -0.5, -0.3)
    group.visible = true
  }
  const strip = () => {
    group.visible = false
    small.clear()
    for (const o of [chair, clock, card, quill]) o?.removeFromParent()
    chair = clock = card = quill = null
    seat = undefined
    hands.length = 0
  }

  // --- the room -----------------------------------------------------------------------------------------
  const build = (level: number): HallPlan => {
    const a = api.interiors.area(HALL)
    const p = planHall(a.x + Math.floor((a.w - W) / 2), a.z + Math.floor((a.d - D) / 2), level)
    plan = p
    furnished = level
    const w = api.world
    for (let z = p.z0; z < p.z0 + D; z++)
      for (let x = p.x0; x < p.x0 + W; x++) {
        w.setBlock(x, cfg.floorY, z, 'administration:floor')
        const door = isOneOf(p.doors, x, z)
        const ring = x === p.x0 || z === p.z0 || x === p.x0 + W - 1 || z === p.z0 + D - 1
        if (ring) wallColumn(w, x, z, Y, cfg.wallHeight, door ? null : 'administration:wall')
        // (a room furnished anew in the same world leaves nothing of the old one)
        else w.setBlock(x, Y, z, p.solid.has(cellKey(x, z)) ? 'administration:fixture' : w.AIR)
      }
    return p
  }
  const show = () => {
    leave()
    const level = opts.level()
    const p = build(level)
    const c = cfg.colors
    shell =
      api.services.find('rooms:kit')?.build({
        dressing: { set: HALL, level, light: { day: cfg.lanternDay }, pools: cfg.pools, tops: HALL_TOPS },
        box: { x0: p.x0, z0: p.z0, w: W, d: D },
        floorY: Y,
        height: cfg.wallHeight,
        sill: cfg.sill,
        mood: cfg.mood,
        night: cfg.night,
        doors: p.doors,
        windows: p.windows,
        look: {
          wall: { material: 'house:paper_stripes', color: c.wall },
          wainscot: { material: 'house:panel', color: c.panel, height: cfg.sill },
          floor: { material: 'house:parquet', color: c.floor },
          trim: { material: 'core:wood', color: c.trim },
          door: { material: 'core:wood', color: c.door },
          curtain: { material: 'house:curtain', color: c.curtain },
          mat: { material: 'house:doormat', color: c.mat },
        },
      }) ?? null
    furnish(p)
  }
  function leave(): void {
    shell?.dispose()
    shell = null
    plan = null
    strip()
    keeper.leave()
  }
  /** Where something stands now: a step back to the door. */
  const outOfTheWay = (p: HallPlan) => {
    for (const { transform: at } of players)
      if (p.solid.has(cellKey(Math.floor(at.x), Math.floor(at.z)))) Object.assign(at, { x: p.entry.x, y: Y, z: p.entry.z, rotY: p.entry.rotY })
  }
  /** Grown while one is in it: what the new level brings is put up at once. */
  const grow = (level: number) => {
    outOfTheWay(build(level))
    shell?.dress(level)
    api.fx.burst('core:sparkle', { x: plan!.x0 + W / 2, y: Y + 2, z: plan!.z0 + D / 2 }, { amount: 2 })
  }
  api.events.on('interior:changed', ({ id }) => {
    if (id !== HALL) return leave()
    show()
    keeper.greet()
    api.audio.play('onboarding:bell', { volume: 0.45 })
  })
  api.events.on('session:started', () => {
    if (!inside()) return leave()
    show()
    keeper.greet()
    outOfTheWay(plan!)
  })
  api.onDispose(leave)

  // --- each frame ----------------------------------------------------------------------------------------
  const cam = api.render.camera
  const tellTime = () => {
    if (!clock) return
    // (it goes with its wall when that is cut low before the camera)
    const yaw = ((cam.shotWeight > 0 ? cam.viewYaw : cam.targetYaw) * Math.PI) / 180
    clock.visible = Math.sin(yaw) > -0.01
    if (!hands.length)
      for (const [name, per] of [
        ['hour', 12],
        ['minute', 1],
      ] as const) {
        // prettier-ignore
        const obj = clock.getObjectByName(name)
        if (obj) hands.push({ obj, rest: obj.rotation.z, per })
      }
    for (const h of hands) h.obj.rotation.z = h.rest - ((api.time.hour - CLOCK_SHOWS) * TURN) / h.per
  }
  api.systems.add({
    id: 'hall',
    phase: 'frame',
    after: ['cutscene:shot'],
    run: ({ dt }) => {
      const p = plan
      if (!p || !inside()) return
      for (const { transform: at } of players) {
        keeper.update(dt, p.seat, Y, at)
        break
      }
      const kapa = keeper.sitting
      if (card) card.visible = !kapa
      if (quill) quill.visible = !keeper.penOut
      seat ??= chair?.getObjectByName('seat')
      if (seat) seat.rotation.y = kapa?.view?.rotation.y ?? 0
      tellTime()
    },
  })
  // the room grows with the office; out through the door
  api.systems.add({
    id: 'hallRoom',
    phase: 'update',
    run: () => {
      if (!plan || !inside() || api.interiors.changing) return
      if (furnished !== opts.level()) grow(opts.level())
      for (const pl of players) {
        if (!isOneOf(plan.doors, Math.floor(pl.transform.x), Math.floor(pl.transform.z))) break
        api.interiors.exit(pl)
        api.audio.play('ui:close')
        break
      }
    },
  })

  // --- what one can do there --------------------------------------------------------------------------------
  const interactions = api.registry('interactions')
  interactions.register({
    id: 'administration:talk',
    priority: 66,
    anim: 'none',
    sound: 'ui:open',
    label: () => t(keeper.sitting ? 'ad.talk' : 'ad.desk'),
    when: (ctx) => !!plan && inside() && (isOneOf(plan.desk, ctx.x, ctx.z) || (Math.floor(plan.seat.x) === ctx.x && Math.floor(plan.seat.z) === ctx.z)),
    run: () => opts.open(),
  })
  interactions.register({
    id: 'administration:kapa',
    priority: 67,
    anim: 'none',
    sound: 'ui:open',
    label: () => t('ad.talk'),
    ...overDesk(() => keeper.sitting),
    run: () => opts.open(),
  })
  interactions.register({
    id: 'administration:browse',
    priority: 65,
    anim: 'none',
    sound: 'ui:open',
    label: () => t('ad.browse'),
    when: (ctx) => !!plan && inside() && opts.hasCatalog() && isOneOf(plan.shelves, ctx.x, ctx.z),
    run: () => opts.open('catalog'),
  })
  if (api.services.find('minimap:island'))
    interactions.register({
      id: 'administration:model',
      priority: 65,
      anim: 'none',
      sound: 'ui:open',
      label: () => t('ad.model'),
      when: (ctx) => !!plan && inside() && isOneOf(plan.table, ctx.x, ctx.z),
      run: () => void api.ui.open('minimap:full'),
    })

  return {
    enter(actor) {
      // (the island can be read only while one is on it: the map and the model need it known)
      api.services.find('minimap:island')?.land()
      const a = api.interiors.area(HALL)
      const { entry } = planHall(a.x + Math.floor((a.w - W) / 2), a.z + Math.floor((a.d - D) / 2), 1)
      api.interiors.enter(HALL, actor, { x: entry.x, y: Y, z: entry.z, rotY: entry.rotY })
    },
    inside,
    kapa: () => (inside() ? keeper.sitting : null),
    frame: (shot, aspect) => {
      for (const { transform: at } of players) if (plan) deskShot(shot, plan.seat, at, Y, aspect, cfg.shot)
    },
  }
}
