/**
 * Your house. It stands near the middle of a new island with a mailbox in front; step in and the
 * room is yours to furnish (decor pieces work inside: furniture, rugs, things on tables, pictures on
 * walls). Wallpapers and floors are items you use inside. The mailbox handles the house loan: take
 * it to grow the house (the builders finish overnight), pay it back whenever you like.
The rooms lie one
 * over another — an attic, a basement dug as a work of its own — and one walks between them on stairs.
 * Levels and finishes are data: content/house/house.levels.json5, house.finishes.json5.
 */
import { definePlugin, type Entity, type Finish, formatNumber, type RegistryEntry, sameFinish, type Services, signal, t, z } from '@sdk'
import {
  approach,
  atticWell,
  basementStairs,
  basementWell,
  behind,
  onSteps,
  planRoom,
  stairsUp,
  wayLength,
  windowsOf,
  type Cell,
  type RoomPlan,
  lampsOf,
  onCell,
  type Steps,
} from './room'
import { roomMaker } from './clearing'
import { Config } from './config'
import { ATTIC, BASEMENT, HOME, ROOM_NAMES, ROOMS, SIDE_ROOM, type Room } from './ids'
import { choices, setupInterior } from './interior'
import { setupMoving } from './moving'
import { setupLetterbox } from './letterbox'
import { Mailbox } from './mailbox'
import { drawHouse, growHouse, mailboxCell } from './grown'
import { doorOn, facingIn, opposite, stepIn, type Wall } from './doors'
import { extendRoom, noWings, SIDES, type Wings } from './wings'
import { setupWorks, type Works } from './works'

export { ATTIC, BASEMENT, HOME }

type Shell = ReturnType<Services['rooms:kit']['build']>
type Surface = Parameters<Services['rooms:kit']['build']>[0]['look']['wall']

export interface LevelDef extends RegistryEntry {
  level: number
  name: string
  model: string
  room: { w: number; d: number }
  /** Its room is a tent of this cloth: no wallpaper, no windows. */
  tent?: { cloth: [string, string] }
  /** An attic up the stairs (cells, walls included). */
  attic?: { w: number; d: number }
  /** The basement that can be dug under it, and what that costs. */
  basement?: { w: number; d: number; cost: number }
  cost: number
}

export interface FinishDef extends RegistryEntry {
  kind: 'wall' | 'floor'
  name: string
  block: string
  price: number
  /** The surface you see (rooms kit). */
  look: Surface
  /** Panelling under a wallpaper. */
  wainscot?: Surface & { height: number }
}

export interface HouseState {
  /** Rooms built on the sides of the hall, with their wallpaper and floor. */
  rooms: Partial<Record<string, { wall: string; floor: string }>>
  /** Cells added to each room on the sides the player chose. */
  wings: Partial<Record<string, Wings>>
  installed: Record<string, Finish>
  level: number
  debt: number
  /** Day what is being built is ready (-1 = nothing is). */
  readyDay: number
  /** It is the basement that is being built, not the next level. */
  digging: boolean
  basement: boolean
  wall: string
  floor: string
  /** The attic's own wallpaper and floor. */
  atticWall: string
  atticFloor: string
  basementWall: string
  basementFloor: string
  lights: boolean
  /** Curtains drawn. */
  curtains: boolean
  furnished: boolean
}

declare module '@sdk' {
  interface Components {
    home?: Record<string, never>
    mailbox?: Record<string, never>
  }
  interface Registries {
    'house:levels': LevelDef
    'house:finishes': FinishDef
  }
  interface Services {
    'house:info': { level(): number; debt(): number; basement(): boolean }
    /** The next house, and ordering it on credit as at the mailbox (the island office does). */
    'house:works': Works
  }
}

export default definePlugin({
  id: 'house',
  version: '0.1.0',
  description: 'Дом: интерьер, мебель, обои и полы, кредит и расширение',
  dependsOn: ['items', 'decor', 'economy', 'rooms', 'player'],
  // placed after the museum, the shop and the sell box: the house takes the next free plot
  optionalDependsOn: ['museum', 'shop', 'nature', 'garden', 'daily', 'mail', 'minimap', 'phone'],

  setup(api) {
    const cfg = api.config.define(Config)
    const levels = api.createRegistry<LevelDef>(
      'house:levels',
      z.looseObject({
        id: z.string(),
        level: z.number().int(),
        name: z.string(),
        model: z.string(),
        room: z.object({ w: z.number().int(), d: z.number().int() }),
        tent: z.object({ cloth: z.tuple([z.string(), z.string()]) }).optional(),
        attic: z.object({ w: z.number().int(), d: z.number().int() }).optional(),
        basement: z.object({ w: z.number().int(), d: z.number().int(), cost: z.number().int().min(0) }).optional(),
        cost: z.number().int().min(0),
      }),
    )
    const finishes = api.createRegistry<FinishDef>(
      'house:finishes',
      z.looseObject({
        id: z.string(),
        kind: z.enum(['wall', 'floor']),
        name: z.string(),
        block: z.string(),
        price: z.number().int().min(0).default(500),
        look: z.object({ material: z.string(), color: z.string() }),
        wainscot: z.object({ material: z.string(), color: z.string(), height: z.number().min(0.1).max(3) }).optional(),
      }),
    )
    api.interiors.define(HOME, { name: 'Мой дом', icon: '🏠' })
    api.interiors.define(ATTIC, { name: 'Мансарда', icon: '🪜' })
    api.interiors.define(BASEMENT, { name: 'Подвал', icon: '🕯️' })
    for (const room of Object.values(SIDE_ROOM)) api.interiors.define(room, { name: ROOM_NAMES[room], icon: '🚪' })
    api.components.define('home', z.object({}))
    api.components.define('mailbox', z.object({}))
    const areaOf = (room: Room) => api.interiors.area(room)
    const inventory = () => api.services.get('items:inventory')
    const decor = () => api.services.get('decor:pieces')

    const fresh = (): HouseState => ({
      wings: {},
      rooms: {},
      installed: {},
      level: 0,
      debt: 0,
      readyDay: -1,
      digging: false,
      basement: false,
      wall: cfg.wall,
      floor: cfg.floor,
      atticWall: cfg.atticWall,
      atticFloor: cfg.atticFloor,
      basementWall: cfg.basementWall,
      basementFloor: cfg.basementFloor,
      lights: true,
      curtains: false,
      furnished: false,
    })
    const state = signal<HouseState>(fresh())
    const set = (patch: Partial<HouseState>) => {
      state.value = { ...state.value, ...patch }
      shell?.setLights(state.value.lights)
      shell?.setCurtains(state.value.curtains)
    }
    let shell: Shell | null = null
    api.save.register<HouseState>({
      version: 5,
      save: () => state.value,
      load: (d) => (state.value = { ...fresh(), ...d }),
      // v2 had no per-room dyes. v1 had no basement: none is dug or being dug, and its finishes are the starting ones (saves made
      // after the basement came, still marked v1, keep theirs)
      // v3 had no wings: no room has any. v4 had no separate rooms: none is built
      migrations: {
        1: (d) => d,
        2: (d) => ({ ...fresh(), ...(d as Partial<HouseState>) }),
        3: (d) => ({ ...(d as object), wings: {} }),
        4: (d) => ({ ...(d as object), rooms: {} }),
      },
    })
    api.services.provide('house:info', { level: () => state.value.level, debt: () => state.value.debt, basement: () => state.value.basement })

    const levelDef = (n = state.value.level) => levels.all().find((l) => l.level === n)
    /** The cloth, while home is a tent. */
    const tent = () => levelDef()?.tent
    const windowed = (room: Room) => room !== BASEMENT && !(room === HOME && tent())
    const plan = (room: Room = HOME): RoomPlan => {
      const l = levelDef()
      const a = areaOf(room)
      const side = { w: cfg.roomSize, d: cfg.roomSize }
      const size = room === ATTIC ? l?.attic : room === BASEMENT ? l?.basement : room === HOME ? l?.room : side
      return extendRoom(planRoom(size?.w ?? 8, size?.d ?? 8, a.w, a.d), state.value.wings[room] ?? noWings())
    }
    /** Does the house have this room? */
    const has = (room: Room): boolean =>
      room === HOME || (room === ATTIC ? !!levelDef()?.attic : room === BASEMENT ? state.value.basement && !!levelDef()?.basement : !!state.value.rooms[room])
    /** The side of the hall a room is built on (the hall and the floors over and under it: none). */
    const sideOf = (room: Room) => SIDES.find((side) => SIDE_ROOM[side] === room)
    /** The doors of a room (area cells of its walls), the wall each is in and the room behind it. */
    const doorsIn = (room: Room): Array<{ to: Room; wall: Wall; cell: Cell }> => {
      const p = plan(room)
      const side = sideOf(room)
      if (side) return [{ to: HOME, wall: opposite(side), cell: doorOn(p, opposite(side)) }]
      if (room !== HOME) return []
      return SIDES.filter((s) => has(SIDE_ROOM[s])).map((s) => ({ to: SIDE_ROOM[s], wall: s, cell: doorOn(p, s) }))
    }
    /** Where one stands having come into a room through its door from another. */
    const through = (to: Room, from: Room) => {
      const door = doorsIn(to).find((d) => d.to === from)
      if (!door) return entrance()
      const at = stepIn(plan(to), door.wall)
      const a = areaOf(to)
      return { x: a.x + at.x + 0.5, y: cfg.floorY + 1, z: a.z + at.z + 0.5, rotY: facingIn(door.wall) }
    }
    /** The stairs of a room (area cells) and where each goes. */
    const stairsIn = (room: Room): Array<{ to: Room; steps: Steps }> => {
      if (sideOf(room)) return []
      const p = plan(room)
      const slope = (height: number, steps: Steps) => height / steps.cells.length
      const up = () => stairsUp(plan(HOME), cfg.wallHeight, cfg.stairCells)
      const below = () => basementStairs(plan(BASEMENT), cfg.basementWallHeight, cfg.basementStairCells)
      if (room === ATTIC) return [{ to: HOME, steps: atticWell(p, slope(cfg.wallHeight, up()), cfg.stairCells - 1) }]
      if (room === BASEMENT) return [{ to: HOME, steps: below() }]
      const out: Array<{ to: Room; steps: Steps }> = []
      if (has(ATTIC)) out.push({ to: ATTIC, steps: up() })
      if (has(BASEMENT)) out.push({ to: BASEMENT, steps: basementWell(p, slope(cfg.basementWallHeight, below()), cfg.basementStairCells) })
      return out
    }
    /** A basement could still be dug under the house. */
    const canDig = () => !state.value.basement && !!levelDef()?.basement
    const hidden = (room: Room): Cell[] => [...stairsIn(room).flatMap((st) => behind(st.steps)), ...doorsIn(room).map((d) => d.cell)]

    // Finishes are items too.
    const registerItems = () => {
      const items = api.registry('items')
      for (const f of finishes.all()) {
        if (items.has(f.id)) continue
        items.register({
          id: f.id,
          name: f.name,
          description: f.kind === 'wall' ? 'Используйте дома, чтобы поклеить.' : 'Используйте дома, чтобы постелить.',
          stack: 1,
          price: f.price,
          icon: { block: f.block },
          tags: ['house:finishes', f.kind === 'wall' ? 'house:wallpapers' : 'house:floorings'],
        })
      }
    }
    api.events.on('content:loaded', registerItems)
    registerItems()
    const blockOf = (finish: string, fallback: string) => finishes.get(finish)?.block ?? fallback

    // --- the rooms: the main one, the attic above it, the basement below ---------------------------
    const inside = () => api.interiors.current === HOME
    /** The room of the house the player is in, or null. */
    const here = (): Room | null => {
      const c = api.interiors.current
      return ROOMS.find((r) => r === c) ?? null
    }
    const FINISH = {
      [HOME]: { wall: 'wall', floor: 'floor' },
      [ATTIC]: { wall: 'atticWall', floor: 'atticFloor' },
      [BASEMENT]: { wall: 'basementWall', floor: 'basementFloor' },
    } as const
    const own = (room: Room) => (room === HOME || room === ATTIC || room === BASEMENT ? FINISH[room] : null)
    /** Under which name a room's wall or floor keeps its dye. */
    const dyeKey = (room: Room, kind: 'wall' | 'floor'): string => own(room)?.[kind] ?? `${room}:${kind}`
    const finishOf = (room: Room, kind: 'wall' | 'floor'): string => {
      const o = own(room)
      return o ? state.value[o[kind]] : (state.value.rooms[room]?.[kind] ?? cfg[kind])
    }
    const wallOf = (room: Room) => finishOf(room, 'wall')
    const floorOf = (room: Room) => finishOf(room, 'floor')
    const heightOf = (room: Room) => (room === ATTIC ? cfg.atticWallHeight : room === BASEMENT ? cfg.basementWallHeight : cfg.wallHeight)
    // Invisible blocks to walk on and into; the rooms kit draws the walls and the floor over them.
    // Under the stairs the floor is not one furniture can stand on, and they are solid: one is carried over them (see `climb`).
    const columnId = (
      room: Room,
      p: RoomPlan,
      lx: number,
      lz: number,
      y: number,
      stairAt: (lx: number, lz: number) => number | null,
      doors: Cell[],
    ): string => {
      const F = cfg.floorY
      const k = p.kindAt(lx, lz)
      const kind = doors.some((c) => c.x === lx && c.z === lz) ? 'door' : k === 'door' && room !== HOME ? 'wall' : k
      if (kind === 'outside' || y < F) return api.world.AIR
      const st = stairAt(lx, lz)
      if (y === F) return st !== null ? 'house:stairs' : blockOf(floorOf(room), 'core:planks')
      if (st !== null && y - F <= st) return 'house:stairs'
      if (kind !== 'wall' || y - F > heightOf(room)) return api.world.AIR
      return blockOf(wallOf(room), 'core:planks')
    }
    const surface = (finish: string, kind: 'wall' | 'floor'): FinishDef | undefined => {
      const f = finishes.get(finish)
      return f?.kind === kind ? f : finishes.all().find((x) => x.kind === kind)
    }
    const dropShell = () => {
      shell?.dispose()
      shell = null
    }
    const showShell = () => {
      dropShell()
      const room = here()
      if (!room) return
      const p = plan(room)
      const a = areaOf(room)
      const tint = (kind: 'wall' | 'floor', look: Surface) => {
        const finish = state.value.installed[dyeKey(room, kind)]
        return finish ? { ...look, finish } : look
      }
      const wall = surface(wallOf(room), 'wall')
      const floor = surface(floorOf(room), 'floor')
      const cell = (c: Cell) => ({ x: a.x + c.x, z: a.z + c.z })
      const steps = stairsIn(room).map((st) => st.steps)
      const look = { body: cfg.stairs, tread: cfg.stairsTop, rail: cfg.stairsRail }
      const under = room === BASEMENT
      shell = api.services.get('rooms:kit').build({
        box: { x0: a.x + p.x0, z0: a.z + p.z0, w: p.w, d: p.d },
        floorY: cfg.floorY + 1,
        height: heightOf(room),
        doors: [...(room === HOME ? [p.door] : []), ...doorsIn(room).map((d) => d.cell)].map(cell),
        windows: under ? [] : windowsOf(p, hidden(room)).map(cell),
        look: {
          wall: tint('wall', wall?.look ?? { material: 'house:paper_dots', color: '#f7ecd6' }),
          wainscot: wall?.wainscot ?? null,
          floor: tint('floor', floor?.look ?? { material: 'core:planks', color: '#ffffff' }),
          trim: cfg.trim,
          door: cfg.door,
          curtain: cfg.curtain,
          mat: cfg.mat,
        },
        flights: steps
          .filter((st) => st.landing)
          .map((st) => ({ cells: st.cells.map(cell), dir: st.dir, wall: st.wall, height: heightOf(room), closed: cfg.stairStyle === 'closed', look })),
        wells: steps.filter((st) => !st.landing).map((st) => ({ cells: st.cells.map(cell), dir: st.dir, wall: st.wall, slope: -st.rise, look })),
        // under the main room its footings, under the attic the storey below
        ...(steps.some((st) => !st.landing) || under
          ? { foundation: { surface: room === ATTIC ? (surface(wallOf(HOME), 'wall')?.look ?? cfg.stairs) : cfg.footings, depth: cfg.footings.depth } }
          : {}),
        ...(room === HOME && tent() ? { tent: tent(), dressing: { set: 'house:tent' } } : {}),
        underground: under,
        lamps: under ? lampsOf(p).map(cell) : [],
      })
      shell.setLights(state.value.lights)
      shell.setCurtains(state.value.curtains)
    }
    /** Where walking takes you out of the room you are in (world cells), set when it is built. */
    let ways: {
      room: Room
      door: Cell | null
      doors: Array<{ to: Room; cell: Cell }>
      steps: Cell[]
      stairs: Array<{ to: Room; steps: Steps }>
      solid: Cell[]
    } | null = null
    const leave = () => {
      dropShell()
      ways = null
    }
    const build = () => {
      // The room's own world starts empty each time you come in: only the room is built.
      const room = here()
      if (!room) return
      const p = plan(room)
      const a = areaOf(room)
      const all = stairsIn(room)
      const world = (c: Cell) => ({ x: a.x + c.x, z: a.z + c.z })
      ways = {
        room,
        door: room === HOME ? world(p.door) : null,
        doors: doorsIn(room).map((d) => ({ to: d.to, cell: world(d.cell) })),
        // (in the room's own cells: where one steps in at each door)
        steps: doorsIn(room).map((d) => stepIn(p, d.wall)),
        stairs: all,
        solid: all.flatMap(({ steps }) => [...steps.cells, ...(steps.landing ? [steps.landing] : [])]).map(world),
      }
      /** Solid blocks over the floor on a cell of stairs (as high as they are drawn there), null elsewhere. */
      const stairAt = (lx: number, lz: number): number | null => {
        for (const { steps } of all) {
          const i = steps.cells.findIndex((c) => c.x === lx && c.z === lz)
          if (i >= 0) return Math.max(1, Math.round((i + 1) * steps.rise))
          if (steps.landing && steps.landing.x === lx && steps.landing.z === lz) return heightOf(room)
        }
        return null
      }
      const doors = doorsIn(room).map((d) => d.cell)
      const w = api.world
      for (let lz = 0; lz < a.d; lz++)
        for (let lx = 0; lx < a.w; lx++) {
          const X = a.x + lx
          const Z = a.z + lz
          for (let y = 0; y < w.height; y++) {
            const id = columnId(room, p, lx, lz, y, stairAt, doors)
            if (w.getBlock(X, y, Z) !== id) w.setBlock(X, y, Z, id)
          }
        }
      makeRoom(room)
      if (room === HOME) moving.tidy()
      showShell()
    }
    const makeRoom = roomMaker<Room>(api, {
      plan,
      flights: (room) => stairsIn(room).map((st) => st.steps),
      doorSteps: (room) => doorsIn(room).map((d) => stepIn(plan(room), d.wall)),
      hidden: (room) => hidden(room),
    })
    const moving = setupMoving(api, { plan, floorY: cfg.floorY + 1, tent: () => !!tent() })
    // nobody steps onto them (or off a rail) by themselves, however low they are there
    api.hooks.tap('movement:blocked', (no, { x, z }) => {
      if (no || !ways) return no
      for (const c of ways.solid) if (c.x === x && c.z === z) return true
      return false
    })
    // the way up to the stairs and the step at a door stay free: furniture there would shut them off
    api.hooks.tap('place:blocked', (no, { x, z }) => {
      if (no || !ways) return no
      const a = areaOf(ways.room)
      const lx = Math.floor(x) - a.x
      const lz = Math.floor(z) - a.z
      if (ways.stairs.some(({ steps }) => approach(steps).some((c) => c.x === lx && c.z === lz))) return true
      for (const c of ways.steps) if (c.x === lx && c.z === lz) return true
      return false
    })
    const furnish = () => {
      if (state.value.furnished) return
      set({ furnished: true })
      const p = plan()
      const a = areaOf(HOME)
      const cx = a.x + p.x0 + Math.floor(p.w / 2)
      const cz = a.z + p.z0 + Math.floor(p.d / 2)
      // (a tent is small: what stands far from the middle of a hut stands by its wall)
      const near = (d: number, size: number) => Math.max(1 - Math.floor(size / 2), Math.min(d, size - 2 - Math.floor(size / 2)))
      for (const s of cfg.starter) decor().place(s.piece, s.variant, cx + near(s.dx, p.w), cz + near(s.dz, p.d), 0)
    }
    api.events.on('interior:changed', ({ id }) => {
      if (!here()) {
        return leave() // gone out: the shell goes too
      }
      build()
      if (id === HOME) furnish()
    })
    api.events.on('session:started', () => {
      const room = here()
      if (!room) return leave()
      build()
      // saved on the stairs, or where they are now: beside them
      const t = player()?.transform
      const a = areaOf(room)
      if (!t) return
      const cell = { x: Math.floor(t.x) - a.x, z: Math.floor(t.z) - a.z }
      for (const { steps } of stairsIn(room)) {
        if (![...steps.cells, ...(steps.landing ? [steps.landing] : [])].some((c) => c.x === cell.x && c.z === cell.z)) continue
        Object.assign(t, { x: a.x + steps.beside.x + 0.5, y: cfg.floorY + 1, z: a.z + steps.beside.z + 0.5 })
      }
    })
    api.onDispose(dropShell)
    const entrance = () => {
      const p = plan()
      const a = areaOf(HOME)
      return { x: a.x + p.spawn.x, y: cfg.floorY + 1, z: a.z + p.spawn.z, rotY: Math.PI }
    }
    const player = () => api.entities.player()
    const goOut = (actor: Entity) => {
      if (api.interiors.changing) return
      api.interiors.exit(actor) // out of the door, facing away from it
      api.audio.play('ui:close')
    }
    // --- walking the stairs -------------------------------------------------------------------------
    /** Somebody on the stairs: carried along the steps as they are drawn, off them in one room and onto them in the next. */
    let climb: {
      who: Entity
      to: Room
      steps: Steps
      room: Room
      /** Along the way (see `onSteps`), how fast (cells a second), and from where one came up to it. */
      s: number
      pace: number
      from: { x: number; y: number; z: number }
      near: number
      /** Coming off them in the new room. */
      arriving: boolean
      heard: number
      unlock: () => void
    } | null = null
    const on = { x: 0, y: 0, z: 0 }
    const endClimb = () => {
      const c = climb
      if (!c) return
      climb = null
      if (c.who.biped) c.who.biped.speed = 0
      c.unlock()
    }
    const take = () => api.control.hold('house:stairs', { freeze: true })
    const startClimb = (who: Entity, to: Room) => {
      heading = null
      const room = here()
      const way = room && stairsIn(room).find((st) => st.to === to)
      const t = who.transform
      if (climb || !room || !way || !t || api.interiors.changing) return
      const a = areaOf(room)
      // from where one is along the way, wherever beside it one came from
      const { beside, dir } = way.steps
      const s = (t.x - a.x - beside.x - 0.5) * dir.x + (t.z - a.z - beside.z - 0.5) * dir.z
      climb = {
        who,
        to,
        room,
        steps: way.steps,
        s: Math.max(0, s),
        from: { x: t.x, y: t.y, z: t.z },
        near: 0,
        pace: 0,
        arriving: false,
        heard: 0,
        unlock: take(),
      }
    }
    const place = (room: Room, steps: Steps, s: number) => {
      const a = areaOf(room)
      onSteps(steps, s, on)
      on.x += a.x
      on.y += cfg.floorY + 1
      on.z += a.z
    }
    /** The room whose stairs one was sent to with a click: up them on getting there. */
    let heading: Room | null = null
    /** On the stairs of the next room, a few steps from its floor, facing it. */
    const arrival = (to: Room, from: Room) => {
      const steps = stairsIn(to).find((st) => st.to === from)?.steps
      if (!steps) return entrance()
      place(to, steps, 0.5 + Math.min(cfg.stairArrive, steps.cells.length - 0.5))
      return { ...on, rotY: Math.atan2(-steps.dir.x, -steps.dir.z) }
    }
    api.systems.add({
      id: 'stairs',
      phase: 'update',
      run: ({ dt }) => {
        const c = climb
        if (!c) return
        const t = c.who.transform
        if (!t || (c.arriving && here() !== c.room)) return endClimb()
        // (behind the veil one waits on the first step of the new room)
        if (c.arriving && api.interiors.changing) return
        const end = wayLength(c.steps)
        const back = c.arriving ? -1 : 1
        c.pace += (1 / cfg.stairPace - c.pace) * Math.min(1, dt / cfg.stairEase)
        c.s = Math.min(end, Math.max(0, c.s + back * dt * c.pace))
        c.near = Math.min(1, c.near + dt / cfg.stairPace)
        place(c.room, c.steps, c.s)
        t.x = c.from.x + (on.x - c.from.x) * c.near
        t.y = c.from.y + (on.y - c.from.y) * c.near
        t.z = c.from.z + (on.z - c.from.z) * c.near
        t.rotY = Math.atan2(c.steps.dir.x * back, c.steps.dir.z * back)
        const walking = c.arriving ? c.s > 0 : c.s < end
        if (c.who.biped) c.who.biped.speed = walking ? cfg.stairLegs : 0
        if (walking && (c.heard += dt) >= cfg.stairPace) {
          c.heard = 0
          api.audio.play('core:step_wood', { at: t, volume: 0.6 })
        }
        if (c.arriving) {
          if (!walking) endClimb()
        } else if (c.s >= end / 2 && !api.interiors.changing) api.interiors.enter(c.to, c.who, arrival(c.to, c.room))
      },
    })
    api.onDispose(endClimb)
    api.events.on('world:generated', endClimb)
    api.events.on('interior:changed', ({ id }) => {
      const c = climb
      if (!c) return
      const steps = id === c.to ? stairsIn(c.to).find((st) => st.to === c.room)?.steps : undefined
      const t = c.who.transform
      if (!steps || !t) return endClimb()
      climb = {
        ...c,
        room: c.to,
        to: c.room,
        steps,
        s: 0.5 + Math.min(cfg.stairArrive, steps.cells.length - 0.5),
        from: { x: t.x, y: t.y, z: t.z },
        near: 1,
        arriving: true,
      }
    })
    // Walking onto the door goes out; onto the first step, up or down.
    api.systems.add({
      id: 'door',
      phase: 'update',
      run: () => {
        if (!ways || climb || ways.room !== here()) return
        const pl = player()
        if (!pl) return
        const t = pl.transform
        const x = Math.floor(t.x)
        const z = Math.floor(t.z)
        if (onCell(ways.door, x, z)) return goOut(pl)
        for (const d of ways.doors) if (onCell(d.cell, x, z)) return void (api.interiors.changing || api.interiors.enter(d.to, pl, through(d.to, ways.room)))
        const walking = api.services.get('player:control').walking
        const a = areaOf(ways.room)
        for (const { to, steps } of ways.stairs) {
          const { beside, dir } = steps
          if (x !== a.x + beside.x || z !== a.z + beside.z) continue
          // from the front only, facing them: passing by is not going up
          const into = (t.x - x - 0.5) * dir.x + (t.z - z - 0.5) * dir.z
          const facing = Math.sin(t.rotY) * dir.x + Math.cos(t.rotY) * dir.z
          if ((into >= cfg.stairCatch && facing > 0.7) || (heading === to && !walking)) return startClimb(pl, to)
        }
        if (!walking) heading = null
      },
    })
    // Lights: dim the room when they're off (after the engine's indoor light).
    api.hooks.tap(
      'light:adjust',
      (st) => {
        if (here() && !state.value.lights) {
          st.ambient *= cfg.dark
          st.sunIntensity *= cfg.dark
        }
        return st
      },
      { priority: 1100 },
    )

    // --- outside: the house and the mailbox --------------------------------------------------------
    const homes = () => [...api.entities.query('home', 'transform')]
    const houseModel = () => ({
      shape: 'voxel' as const,
      ref: levelDef()?.model ?? 'house:house_1',
      size: [cfg.size, 3, cfg.size] as [number, number, number],
      color: '#f7ecd6',
      anchor: 'bottom' as const,
    })
    api.findRegistry('minimap:marks')?.register({ id: 'house:home', color: '#e07a5f', icon: '🏠', label: 'Мой дом', order: 10, of: 'home' })
    const site = () => ({ w: cfg.size, d: cfg.size, front: cfg.frontRows, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance })
    const placeHouse = () => {
      // the house, a free column (its ring) and one for the mailbox, in front of the house's corner
      const spec = { ...site(), w: cfg.size + 2 }
      const plot = api.placement.find({ x: api.placement.sizeX / 2 - cfg.size / 2, z: api.placement.sizeZ / 2 - cfg.size / 2 }, spec, 4)
      if (!plot) return null
      api.placement.clear(plot, spec)
      const home = api.entities.spawn({
        name: 'Мой дом',
        transform: { x: plot.x + cfg.size / 2, y: plot.y, z: plot.z + cfg.size / 2, rotY: 0 },
        model: houseModel(),
        blocker: { w: cfg.size, d: cfg.size, h: 5 },
        home: {},
      })
      const box = mailboxCell(plot, cfg.size)
      api.entities.spawn({
        name: 'Почтовый ящик',
        transform: { x: box.x + 0.5, y: plot.y, z: box.z + 0.5, rotY: 0 },
        model: {
          shape: 'voxel',
          ref: 'house:mailbox',
          size: [1, 1, 1],
          color: '#6aa0d8',
          anchor: 'bottom',
        },
        blocker: { w: 1, d: 1, h: 2 },
        blobShadow: { radius: 0.3, opacity: 0.2 },
        mailbox: {},
      })
      return home
    }
    api.placement.mark('mailbox', 'building')
    const letterbox = setupLetterbox(api, cfg)
    api.events.on('session:started', () => {
      if (!homes().length && !placeHouse()) api.log.warn('no place for the house')
      for (const h of homes()) growHouse(api, h, { size: cfg.size, site: site(), model: houseModel() })
      // every level's building loads now, so the house doesn't vanish for a while when it grows
      void api.render.models.preload(levels.all().map((l) => l.model))
    })
    const refreshHouse = () => {
      for (const h of homes()) drawHouse(api, h, { size: cfg.size, model: houseModel() })
    }

    setupWorks(api, {
      state,
      set,
      cfg,
      levelDef,
      rooms: () => ROOMS.filter(has).map((id) => ({ id, plan: plan(id), area: areaOf(id) })),
      built: (room) => has(room as Room),
      grown: (change) => {
        const before = ROOMS.map((room) => plan(room))
        change()
        moving.grow(before)
        if (here()) build()
      },
    })
    // The builders work overnight (also when the date was set back since the order: not until it comes round again).
    api.events.on('time:day', ({ dayIndex }) => {
      if (state.value.readyDay > dayIndex + 1) set({ readyDay: dayIndex + 1 })
      const s = state.value
      if (s.readyDay < 0 || dayIndex < s.readyDay) return
      if (s.digging) {
        set({ basement: true, digging: false, readyDay: -1 })
        if (here()) build()
        api.ui.notify(t('Готово: подвал! Вниз — по лестнице у левой стены.'), { icon: '🏠' })
        return
      }
      const next = levelDef(s.level + 1)
      const before = ROOMS.map((room) => plan(room))
      set({ level: next ? s.level + 1 : s.level, readyDay: -1 })
      moving.grow(before)
      refreshHouse()
      if (here()) build()
      const done = next?.attic ? 'Готово: {name}! Наверх — по лестнице у задней стены.' : 'Готово: {name}! Комната стала больше.'
      if (next) api.ui.notify(t(done, { name: t(next.name) }), { icon: '🏠' })
    })

    // --- interactions -----------------------------------------------------------------------------
    const interactions = api.registry('interactions')
    interactions.register({
      id: 'house:enter',
      entity: 'home',
      priority: 50,
      anim: 'none',
      sound: 'ui:open',
      label: 'Войти домой',
      run: (ctx) => api.interiors.enter(HOME, ctx.actor, entrance()),
    })
    interactions.register({
      id: 'house:mailbox',
      entity: 'mailbox',
      priority: 50,
      anim: 'none',
      sound: 'ui:open',
      label: () => (api.services.find('mail:box')?.waiting() ? t('Почтовый ящик') + ' ✉️' : t('Почтовый ящик')),
      // new letters first; the loan and the house from there
      run: () => letterbox.open(api.services.find('mail:box')?.waiting() ? 'mail:letters' : 'house:mailbox'),
    })
    const atDoor = (ctx: { x: number; z: number }) => {
      if (!inside()) return false
      const p = plan()
      const a = areaOf(HOME)
      return ctx.x - a.x === p.door.x && ctx.z - a.z === p.door.z
    }
    interactions.register({
      id: 'house:leave',
      priority: 60,
      anim: 'none',
      label: 'Выйти',
      when: atDoor,
      run: (ctx) => goOut(ctx.actor),
    })
    interactions.register({
      id: 'house:lights',
      button: 'secondary',
      priority: 60,
      anim: 'none',
      sound: 'ui:click',
      label: () => (state.value.lights ? t('Выключить свет') : t('Включить свет')),
      // (a click on the stairs is for walking them: the action button asks which)
      when: (ctx) => atDoor(ctx) || (ctx.via !== 'click' && !!stairsAt(ctx)),
      run: () => void set({ lights: !state.value.lights }),
    })
    /** The stairs a cell is part of. */
    const stairsAt = (ctx: { x: number; z: number }) => {
      const room = here()
      if (!room || !ways) return undefined
      const a = areaOf(room)
      return ways.stairs.find(({ steps }) =>
        [...steps.cells, ...(steps.landing ? [steps.landing] : [])].some((c) => a.x + c.x === ctx.x && a.z + c.z === ctx.z),
      )
    }
    interactions.register({
      id: 'house:stairs',
      priority: 60,
      // a click on them from anywhere in the room: straight to the first step
      reach: 32,
      anim: 'none',
      label: (ctx) => ((stairsAt(ctx)?.steps.rise ?? 1) > 0 ? t('Подняться') : t('Спуститься')),
      when: (ctx) => !!ctx.actor.player && !climb && !!stairsAt(ctx),
      run: (ctx) => {
        const st = stairsAt(ctx)
        const t = ctx.actor.transform
        if (!st || !t) return false
        // before the first step: up; from anywhere else round to it first
        const a = areaOf(here()!)
        const x = a.x + st.steps.beside.x
        const z = a.z + st.steps.beside.z
        if (Math.floor(t.x) === x && Math.floor(t.z) === z) startClimb(ctx.actor, st.to)
        else if (api.services.get('player:control').walkTo(x, z)) heading = st.to
        else return false
      },
    })
    // the curtains: use a window (the wall cell it is in)
    interactions.register({
      id: 'house:curtains',
      priority: 55,
      anim: 'none',
      sound: 'ui:click',
      label: () => (state.value.curtains ? t('Открыть шторы') : t('Задёрнуть шторы')),
      when: (ctx) => {
        const room = here()
        return !!room && windowed(room) && windowsOf(plan(room), hidden(room)).some((c) => c.x === ctx.x - areaOf(room).x && c.z === ctx.z - areaOf(room).z)
      },
      run: () => void set({ curtains: !state.value.curtains }),
    })
    /** Put up the wallpaper or the floor from a pocket slot in the room one stands in; the old one comes back. */
    const applyFinish = (actor: Entity, index: number | null | undefined): boolean => {
      if (index === null || index === undefined) return false
      const slot = actor.inventory?.slots[index]
      const f = finishes.get(slot?.id ?? '')
      const room = here()
      if (!f || !slot || !room) return false
      if (room === HOME && tent()) {
        api.ui.toast(t('house.tent.noFinish'))
        return false
      }
      const old = f.kind === 'wall' ? wallOf(room) : floorOf(room)
      const key = dyeKey(room, f.kind)
      const o = own(room)
      const installed = { ...state.value.installed }
      const previous = installed[key]
      if (old === f.id && sameFinish(previous, slot.finish)) {
        api.ui.toast(t('Уже так и есть.'))
        return false
      }
      if (!inventory().take(actor, index, 1)) return false
      if (slot.finish) installed[key] = slot.finish
      else delete installed[key]
      set(
        o
          ? { [o[f.kind]]: f.id, installed }
          : { rooms: { ...state.value.rooms, [room]: { wall: wallOf(room), floor: floorOf(room), [f.kind]: f.id } }, installed },
      )
      inventory().give(actor, old, 1, { quiet: true, finish: previous }) // the old one comes back
      build()
      return true
    }
    interactions.register({
      id: 'house:finish',
      tool: '#house:finishes',
      priority: 25,
      label: (ctx) => (finishes.get(ctx.held ?? '')?.kind === 'floor' ? t('Постелить пол') : t('Поклеить обои')),
      sound: 'core:dig',
      when: (ctx) => !!here() && !!finishes.get(ctx.held ?? ''),
      run: (ctx) => applyFinish(ctx.actor, ctx.actor.inventory?.equipped),
    })

    setupInterior(api, {
      room: () => {
        const room = here()
        return (
          room && {
            name: t(ROOM_NAMES[room]),
            windows: windowed(room),
            canvas: room === HOME && !!tent(),
            wall: wallOf(room),
            floor: floorOf(room),
          }
        )
      },
      lights: () => state.value.lights,
      curtains: () => state.value.curtains,
      setLights: (lights) => set({ lights }),
      setCurtains: (curtains) => set({ curtains }),
      carried: (kind) => choices(player()?.inventory?.slots, (id) => finishes.get(id)?.kind, kind),
      nameOf: (id) => t(finishes.get(id)?.name ?? id),
      apply: (index) => !!player() && applyFinish(player()!, index),
    })
    api.ui.window({
      id: 'house:mailbox',
      get title() {
        return t('Почтовый ящик')
      },
      component: () => <Mailbox api={api} state={state} set={set} levelDef={levelDef} />,
    })

    api.findRegistry('daily:sections')?.register({
      id: 'house:today',
      order: 42,
      line: () => {
        const s = state.value
        if (s.readyDay >= 0)
          return {
            icon: '🏗',
            text: s.digging ? t('Строители копают подвал — к утру он будет готов.') : t('Строители заканчивают дом — к утру он станет больше.'),
            today: true,
          }
        if (s.debt > 0)
          return {
            icon: '🏠',
            text: t('Кредит за дом: {debt} 🪙. Платить можно у почтового ящика.', { debt: formatNumber(s.debt) }),
          }
        return levelDef(s.level + 1) || canDig() ? null : { icon: '🏠', text: t('Дом построен полностью. Самое время его обставить!') }
      },
    })

    api.commands.register({
      name: 'house',
      description: t('Дом: house · house in / up / down / out · house level 2 · house basement · house paid'),
      usage: '[in | up | down | out | level N | basement | paid]',
      run: ([what, n]) => {
        const pl = player()
        const rebuild = () => {
          const room = here()
          if (room && has(room)) build()
          else if (room && pl) api.interiors.enter(HOME, pl, entrance())
        }
        if (what === 'in' && pl) api.interiors.enter(HOME, pl, entrance())
        const floors: Room[] = [BASEMENT, HOME, ATTIC]
        const next = floors[floors.indexOf(here() ?? HOME) + (what === 'up' ? 1 : -1)]
        if ((what === 'up' || what === 'down') && pl && next && has(next)) api.interiors.enter(next, pl, arrival(next, here() ?? HOME))
        if (what === 'out' && pl) api.interiors.exit(pl)
        if (what === 'level' && levelDef(Number(n))) {
          set({ level: Number(n), readyDay: -1, digging: false })
          refreshHouse()
          rebuild()
        }
        if (what === 'basement') {
          set({ basement: !state.value.basement })
          rebuild()
        }
        if (what === 'paid') set({ debt: 0 })
        const s = state.value
        const yes = (on: boolean, a: string, b: string) => t(on ? a : b)
        const about = {
          name: t(levelDef()?.name ?? ''),
          level: s.level,
          v: yes(s.basement, 'есть', 'нет'),
          debt: s.debt,
          wall: s.wall,
          floor: s.floor,
          v2: yes(s.lights, 'вкл', 'выкл'),
        }
        return t('{name} (уровень {level}), подвал {v}, долг {debt}, обои {wall}, пол {floor}, свет {v2}', about)
      },
    })
  },
})
