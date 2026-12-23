/**
 * Your house. It stands near the middle of a new island with a mailbox in front; step in and the
 * room is yours to furnish (decor pieces work inside: furniture, rugs, things on tables, pictures on
 * walls). Wallpapers and floors are items you use inside. The mailbox handles the house loan: take
 * it to grow the house (the builders finish overnight), pay it back whenever you like.
The rooms lie one
 * over another — an attic, a basement dug as a work of its own — and one walks between them on stairs.
 * Levels and finishes are data: content/house/house.levels.json5, house.finishes.json5.
 */
import {
  sameFinish,
  type Finish,
  t,
  regrow,
  definePlugin,
  signal,
  ui,
  z,
  type Entity,
  type PluginApi,
  type ReadonlySignal,
  type RegistryEntry,
  type Services,
} from '@sdk'
import {
  approach,
  atticWell,
  basementStairs,
  basementWell,
  behind,
  moveToWall,
  nearest,
  onSteps,
  payment,
  planRoom,
  stairsUp,
  wayLength,
  windowsOf,
  type Cell,
  type RoomPlan,
  type Steps,
  mayOrder,
} from './room'

export const HOME = 'house:home'
/** The attic of the biggest house, up the stairs. */
export const ATTIC = 'house:attic'
/** The basement, down the stairs. */
export const BASEMENT = 'house:basement'
const ROOMS = [HOME, ATTIC, BASEMENT] as const
type Room = (typeof ROOMS)[number]

type Shell = ReturnType<Services['rooms:kit']['build']>
type Surface = Parameters<Services['rooms:kit']['build']>[0]['look']['wall']

export interface LevelDef extends RegistryEntry {
  level: number
  name: string
  model: string
  room: { w: number; d: number }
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

interface HouseState {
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
    'house:works': { next(): { name: string; cost: number } | null; order(): ReturnType<typeof mayOrder> }
  }
}

const Config = z.object({
  floorY: z.number().int().min(2).max(24).default(8).meta({ label: 'floor y', step: 1 }),
  wallHeight: z.number().int().min(2).max(8).default(4).meta({ label: 'wall height', step: 1 }),
  /** House footprint (cells) — matches the models (32 voxels at 1/8). */
  size: z.number().int().min(2).max(8).default(5).meta({ step: 1 }),
  frontRows: z.number().int().min(1).max(4).default(2).meta({ label: 'front rows', step: 1 }),
  clearance: z.number().int().min(0).max(8).default(2).meta({ step: 1 }),
  /** Starting finishes. */
  wall: z.string().default('house:wall_cream'),
  floor: z.string().default('house:floor_planks'),
  /** The attic and the basement: lower walls, their own starting finishes. */
  atticWallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'attic wall height', step: 1 }),
  atticWall: z.string().default('house:wall_logs'),
  atticFloor: z.string().default('house:floor_planks'),
  basementWallHeight: z.number().int().min(2).max(8).default(3).meta({ label: 'basement wall height', step: 1 }),
  basementWall: z.string().default('house:wall_stone'),
  basementFloor: z.string().default('house:floor_flags'),
  /** Stairs: panelled down to the floor (`closed`) or open under the steps, how many cells long, their surfaces. */
  stairStyle: z.enum(['closed', 'open']).default('closed').meta({ label: 'stairs' }),
  stairCells: z.number().int().min(2).max(8).default(5).meta({ label: 'stairs up (cells)', step: 1 }),
  basementStairCells: z.number().int().min(2).max(8).default(4).meta({ label: 'basement stairs (cells)', step: 1 }),
  stairs: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:panel', color: '#f4ead8' }),
  stairsTop: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#d8a878' }),
  stairsRail: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#b98655' }),
  /** Seconds to walk over a cell of stairs; how far up or down them one comes into a room (cells). */
  stairPace: z.number().min(0.1).max(2).default(0.34).meta({ label: 'stairs (s/cell)', step: 0.02 }),
  stairArrive: z.number().min(0.5).max(6).default(2.2).meta({ label: 'arrive on the stairs', step: 0.1 }),
  /** How briskly the legs go on them (`biped.speed`, 1 = walking). */
  stairLegs: z.number().min(0).max(2).default(0.9).meta({ step: 0.05 }),
  /** How far past the middle of the cell before them, facing them, one is taken up or down (cells; touching them is 0.2). */
  stairCatch: z.number().min(0).max(0.2).default(0.15).meta({ step: 0.01 }),
  /** What the house stands on once it has a basement (blocks deep): hides the opening in the floor from the side. */
  footings: z
    .object({ material: z.string(), color: z.string(), depth: z.number().min(0.5).max(5) })
    .default({ material: 'house:masonry', color: '#b9ada0', depth: 2.4 }),
  /** Trims, the door and the mat (rooms kit surfaces). */
  trim: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:painted_wood', color: '#fbf6ee' }),
  door: z.object({ material: z.string(), color: z.string() }).default({ material: 'core:wood', color: '#e9c9a3' }),
  curtain: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:curtain', color: '#fffaf2' }),
  mat: z.object({ material: z.string(), color: z.string() }).default({ material: 'house:doormat', color: '#e8d2ae' }),
  /** The rooms after dark, where their wall lamps don't reach across: the ambient light left, and how far it turns to the lamps' colour. */
  nightAmbient: z.number().min(0).max(4).default(1.4).meta({ label: 'night ambient', step: 0.05 }),
  nightWarm: z.number().min(0).max(1).default(0.6).meta({ label: 'night warmth', step: 0.05 }),
  /** With the lights off: share of the room light left. */
  dark: z.number().min(0).max(1).default(0.4).meta({ label: 'lights off', step: 0.05 }),
  /** Furniture put in the room the first time you come home. */
  starter: z.array(z.object({ piece: z.string(), variant: z.string(), dx: z.number(), dz: z.number() })).default([
    { piece: 'decor:bed', variant: 'mint', dx: -2, dz: -2 },
    { piece: 'decor:rug_round', variant: 'pink', dx: 0, dz: 0 },
    { piece: 'decor:table', variant: 'natural', dx: 2, dz: -2 },
  ]),
})
type Config = z.infer<typeof Config>

export default definePlugin({
  id: 'house',
  version: '0.1.0',
  description: 'Дом: интерьер, мебель, обои и полы, кредит и расширение',
  dependsOn: ['items', 'decor', 'economy', 'rooms', 'player'],
  // placed after the museum, the shop and the sell box: the house takes the next free plot
  optionalDependsOn: ['museum', 'shop', 'nature', 'garden', 'daily', 'mail', 'minimap'],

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
    api.components.define('home', z.object({}))
    api.components.define('mailbox', z.object({}))
    const areaOf = (room: Room) => api.interiors.area(room)
    const inventory = () => api.services.get('items:inventory')
    const decor = () => api.services.get('decor:pieces')

    const fresh = (): HouseState => ({
      installed: {},
      level: 1,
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
      version: 3,
      save: () => state.value,
      load: (d) => (state.value = { ...fresh(), ...d }),
      // v2 had no per-room dyes. v1 had no basement: none is dug or being dug, and its finishes are the starting ones (saves made
      // after the basement came, still marked v1, keep theirs)
      migrations: { 1: (d) => d, 2: (d) => ({ ...fresh(), ...(d as Partial<HouseState>) }) },
    })
    api.services.provide('house:info', { level: () => state.value.level, debt: () => state.value.debt, basement: () => state.value.basement })

    const levelDef = (n = state.value.level) => levels.all().find((l) => l.level === n)
    api.services.provide('house:works', {
      next: () => levelDef(state.value.level + 1) ?? null,
      order: () => {
        const next = levelDef(state.value.level + 1)
        const may = mayOrder(state.value.debt, state.value.readyDay, !!next)
        if (may === 'ok') set({ debt: next!.cost, readyDay: api.time.dayIndex + 1 })
        return may
      },
    })
    const plan = (room: Room = HOME): RoomPlan => {
      const l = levelDef()
      const a = areaOf(room)
      const size = room === ATTIC ? l?.attic : room === BASEMENT ? l?.basement : l?.room
      return planRoom(size?.w ?? 8, size?.d ?? 8, a.w, a.d)
    }
    /** Does the house have this room? */
    const has = (room: Room): boolean => room === HOME || (room === ATTIC ? !!levelDef()?.attic : state.value.basement && !!levelDef()?.basement)
    /** The stairs of a room (area cells) and where each goes. */
    const stairsIn = (room: Room): Array<{ to: Room; steps: Steps }> => {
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
    const hidden = (room: Room): Cell[] => stairsIn(room).flatMap((st) => behind(st.steps))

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
    const wallOf = (room: Room) => state.value[FINISH[room].wall]
    const floorOf = (room: Room) => state.value[FINISH[room].floor]
    const heightOf = (room: Room) => (room === HOME ? cfg.wallHeight : room === ATTIC ? cfg.atticWallHeight : cfg.basementWallHeight)
    // Invisible blocks to walk on and into; the rooms kit draws the walls and the floor over them.
    // Under the stairs the floor is not one furniture can stand on, and they are solid: one is carried over them (see `climb`).
    const columnId = (room: Room, p: RoomPlan, lx: number, lz: number, y: number, stairAt: (lx: number, lz: number) => number | null): string => {
      const F = cfg.floorY
      const k = p.kindAt(lx, lz)
      const kind = k === 'door' && room !== HOME ? 'wall' : k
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
        const finish = state.value.installed[FINISH[room][kind]]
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
        night: { ambient: cfg.nightAmbient, warm: cfg.nightWarm },
        doors: room === HOME ? [cell(p.door)] : [],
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
        underground: under,
        lamps: under ? lampsOf(p).map(cell) : [],
      })
      shell.setLights(state.value.lights)
      shell.setCurtains(state.value.curtains)
    }
    /** Where walking takes you out of the room you are in (world cells), set when it is built. */
    let ways: { room: Room; door: Cell | null; stairs: Array<{ to: Room; steps: Steps }>; solid: Cell[] } | null = null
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
      const w = api.world
      for (let lz = 0; lz < a.d; lz++)
        for (let lx = 0; lx < a.w; lx++) {
          const X = a.x + lx
          const Z = a.z + lz
          for (let y = 0; y < w.height; y++) {
            const id = columnId(room, p, lx, lz, y, stairAt)
            if (w.getBlock(X, y, Z) !== id) w.setBlock(X, y, Z, id)
          }
        }
      makeRoom(room)
      showShell()
    }
    /**
     * Things where the stairs now are (an island from before them, a bigger house) go to the nearest free place
     * of the room, with what stands on them; pictures behind them, to the nearest free wall. No place: they stay.
     */
    const makeRoom = (room: Room) => {
      const p = plan(room)
      const a = areaOf(room)
      const all = stairsIn(room).map((st) => st.steps)
      if (!all.length) return
      const on = (cells: ReadonlyArray<Cell>, x: number, z: number) => cells.some((c) => c.x === x && c.z === z)
      const taken = all.flatMap((st) => (st.landing ? [...st.cells, st.landing] : st.cells))
      // (nor may furniture shut them off)
      const shut = [...taken, ...all.flatMap(approach)]
      const walls = hidden(room)
      const panes = windowsOf(p, walls)
      const things = [...api.entities.query('transform')].filter((e) => !e.player && api.interiors.roomAt(e.transform.x, e.transform.z) === room)
      const cellOf = (e: Entity) => ({ x: Math.floor(e.transform!.x) - a.x, z: Math.floor(e.transform!.z) - a.z })
      const layer = (e: Entity) => (e.decor ? decor().get(e.decor.piece)?.layer : undefined)
      const move = (e: Entity, to: Cell) => {
        e.transform!.x = a.x + to.x + 0.5
        e.transform!.z = a.z + to.z + 0.5
        api.world.updateBlocker(e)
      }
      const free = (x: number, z: number) => decor().freeCell(a.x + x, a.z + z) !== null
      // furniture first (what stands on it goes along), then rugs and what lies about
      for (const e of things.sort((m, n) => Number(layer(n) === 'floor') - Number(layer(m) === 'floor'))) {
        const c = cellOf(e)
        const kind = layer(e)
        if (kind === 'wall') {
          if (!on(walls, c.x, c.z)) continue
          const hung = (x: number, z: number) => things.some((o) => o !== e && layer(o) === 'wall' && cellOf(o).x === x && cellOf(o).z === z)
          const corner = (x: number, z: number) => (x === p.x0 || x === p.x0 + p.w - 1) && (z === p.z0 || z === p.z0 + p.d - 1)
          const to = nearest(c.x, c.z, p, (x, z) => p.kindAt(x, z) === 'wall' && !corner(x, z) && !on(walls, x, z) && !on(panes, x, z) && !hung(x, z))
          if (!to) continue
          move(e, to)
          // facing into the room from whichever wall it is now
          e.transform!.rotY = to.z === p.z0 ? 0 : to.z === p.z0 + p.d - 1 ? Math.PI : to.x === p.x0 ? Math.PI / 2 : -Math.PI / 2
        } else if (on(kind === 'floor' ? shut : taken, c.x, c.z)) {
          const rug = (x: number, z: number) => things.some((o) => layer(o) === 'rug' && cellOf(o).x === x && cellOf(o).z === z)
          const to = nearest(c.x, c.z, p, (x, z) => free(x, z) && (kind !== 'rug' || !rug(x, z)))
          if (!to) continue
          if (kind === 'floor') decor().shift(e, a.x + to.x, a.z + to.z)
          else move(e, to)
        }
      }
    }
    // nobody steps onto them (or off a rail) by themselves, however low they are there
    api.hooks.tap('movement:blocked', (no, { x, z }) => {
      if (no || !ways) return no
      for (const c of ways.solid) if (c.x === x && c.z === z) return true
      return false
    })
    // the way up to the stairs stays free: furniture there would shut them off
    api.hooks.tap('place:blocked', (no, { x, z }) => {
      if (no || !ways) return no
      const a = areaOf(ways.room)
      return ways.stairs.some(({ steps }) => approach(steps).some((c) => a.x + c.x === Math.floor(x) && a.z + c.z === Math.floor(z)))
    })
    const furnish = () => {
      if (state.value.furnished) return
      set({ furnished: true })
      const p = plan()
      const a = areaOf(HOME)
      const cx = a.x + p.x0 + Math.floor(p.w / 2)
      const cz = a.z + p.z0 + Math.floor(p.d / 2)
      for (const s of cfg.starter) decor().place(s.piece, s.variant, cx + s.dx, cz + s.dz, 0)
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
      /** Along the way (see `onSteps`), and from where one came up to it. */
      s: number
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
      climb = { who, to, room, steps: way.steps, s: Math.max(0, s), from: { x: t.x, y: t.y, z: t.z }, near: 0, arriving: false, heard: 0, unlock: take() }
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
        c.s = Math.min(end, Math.max(0, c.s + (back * dt) / cfg.stairPace))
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
    const placeHouse = () => {
      // the house, a free column (its ring) and one for the mailbox, in front of the house's corner
      const spec = { w: cfg.size + 2, d: cfg.size, front: cfg.frontRows, ground: ['#core:grassland'], level: api.world.ground, apart: cfg.clearance }
      const plot = api.placement.find({ x: api.world.sizeX / 2 - cfg.size / 2, z: api.world.sizeZ / 2 - cfg.size / 2 }, spec, 4)
      if (!plot) return null
      api.placement.clear(plot, spec)
      const home = api.entities.spawn({
        name: 'Мой дом',
        transform: { x: plot.x + cfg.size / 2, y: plot.y, z: plot.z + cfg.size / 2, rotY: 0 },
        model: houseModel(),
        blocker: { w: cfg.size, d: cfg.size, h: 5 },
        home: {},
      })
      api.entities.spawn({
        name: 'Почтовый ящик',
        transform: { x: plot.x + cfg.size + 1.5, y: plot.y, z: plot.z + cfg.size + 0.5, rotY: 0 },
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
    api.events.on('session:started', () => {
      if (!homes().length && !placeHouse()) api.log.warn('no place for the house')
      // a house from a save made when it was smaller: as big as now, its front where it was
      for (const h of homes()) {
        const was = h.blocker?.w
        if (!was || was === cfg.size) continue
        Object.assign(h.transform, regrow(h.transform, was, cfg.size))
        api.entities.set(h, 'blocker', { w: cfg.size, d: cfg.size, h: 5 })
        api.render.views.setModel(h, houseModel())
      }
      // every level's building loads now, so the house doesn't vanish for a while when it grows
      void api.render.models.preload(levels.all().map((l) => l.model))
    })
    const refreshHouse = () => {
      for (const h of homes()) api.render.views.setModel(h, houseModel())
    }

    // The builders work overnight.
    api.events.on('time:day', ({ dayIndex }) => {
      const s = state.value
      if (s.readyDay < 0 || dayIndex < s.readyDay) return
      if (s.digging) {
        set({ basement: true, digging: false, readyDay: -1 })
        if (here()) build()
        api.ui.notify('Готово: подвал! Вниз — по лестнице у левой стены.', { icon: '🏠' })
        return
      }
      const next = levelDef(s.level + 1)
      const before = ROOMS.map((room) => plan(room))
      set({ level: next ? s.level + 1 : s.level, readyDay: -1 })
      // pictures and shelves go out with the walls they hang on
      for (const e of api.entities.query('decor', 'transform')) {
        const i = ROOMS.findIndex((room) => room === api.interiors.roomAt(e.transform.x, e.transform.z))
        if (i < 0 || decor().get(e.decor.piece)?.layer !== 'wall') continue
        const a = areaOf(ROOMS[i]!)
        const at = moveToWall(before[i]!, plan(ROOMS[i]!), Math.floor(e.transform.x) - a.x, Math.floor(e.transform.z) - a.z)
        if (!at) continue
        e.transform.x = a.x + at.x + 0.5
        e.transform.z = a.z + at.z + 0.5
        api.world.updateBlocker(e)
      }
      refreshHouse()
      if (here()) build()
      if (next)
        api.ui.notify(next.attic ? `Готово: ${next.name}! Наверх — по лестнице у задней стены.` : `Готово: ${next.name}! Комната стала больше.`, { icon: '🏠' })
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
      run: () => void api.ui.open(api.services.find('mail:box')?.waiting() ? 'mail:letters' : 'house:mailbox'),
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
      label: () => (state.value.lights ? 'Выключить свет' : 'Включить свет'),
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
      label: (ctx) => ((stairsAt(ctx)?.steps.rise ?? 1) > 0 ? 'Подняться' : 'Спуститься'),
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
      label: () => (state.value.curtains ? 'Открыть шторы' : 'Задёрнуть шторы'),
      when: (ctx) => {
        const room = here()
        return !!room && room !== BASEMENT && windowsOf(plan(room), hidden(room)).some((c) => c.x === ctx.x - areaOf(room).x && c.z === ctx.z - areaOf(room).z)
      },
      run: () => void set({ curtains: !state.value.curtains }),
    })
    interactions.register({
      id: 'house:finish',
      tool: '#house:finishes',
      priority: 25,
      label: (ctx) => (finishes.get(ctx.held ?? '')?.kind === 'floor' ? 'Постелить пол' : 'Поклеить обои'),
      sound: 'core:dig',
      when: (ctx) => !!here() && !!finishes.get(ctx.held ?? ''),
      run: (ctx) => {
        const f = finishes.get(ctx.held!)
        const room = here()
        if (!f || !room) return false
        const old = f.kind === 'wall' ? wallOf(room) : floorOf(room)
        const key = FINISH[room][f.kind]
        const installed = { ...state.value.installed }
        const previous = installed[key]
        const index = ctx.actor.inventory?.equipped
        if (index === null || index === undefined) return false
        const slot = ctx.actor.inventory?.slots[index]
        if (slot?.id !== f.id) return false
        if (old === f.id && sameFinish(previous, slot.finish)) {
          api.ui.toast('Уже так и есть.')
          return false
        }
        if (!inventory().take(ctx.actor, index, 1)) return false
        if (slot.finish) installed[key] = slot.finish
        else delete installed[key]
        set({ [key]: f.id, installed })
        inventory().give(ctx.actor, old, 1, { quiet: true, finish: previous }) // the old one comes back
        build()
      },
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
          return { icon: '🏗', text: s.digging ? 'Строители копают подвал — к утру он будет готов.' : 'Строители заканчивают дом — к утру он станет больше.' }
        if (s.debt > 0)
          return {
            icon: '🏠',
            text: `Кредит за дом: ${s.debt.toLocaleString('ru-RU')} 🪙. Платить можно у почтового ящика.`,
          }
        return levelDef(s.level + 1) || canDig() ? null : { icon: '🏠', text: 'Дом построен полностью. Самое время его обставить!' }
      },
    })

    api.commands.register({
      name: 'house',
      description: 'Дом: house · house in / up / down / out · house level 2 · house basement · house paid',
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
        return `${levelDef()?.name} (уровень ${s.level}), подвал ${s.basement ? 'есть' : 'нет'}, долг ${s.debt}, обои ${s.wall}, пол ${s.floor}, свет ${s.lights ? 'вкл' : 'выкл'}`
      },
    })
  },
})

// --- the mailbox: the loan ----------------------------------------------------------------------

function Mailbox(props: {
  api: PluginApi
  state: ReadonlySignal<HouseState>
  set: (p: Partial<HouseState>) => void
  levelDef: (n?: number) => LevelDef | undefined
}) {
  const { api } = props
  const s = props.state.value
  const wallet = api.services.get('economy:wallet')
  const bells = wallet.bells.value
  const cur = props.levelDef(s.level)
  const next = props.levelDef(s.level + 1)
  const fmt = (n: number) => n.toLocaleString('ru-RU')
  const pay = (want: number) => {
    const n = payment(want, s.debt, bells)
    if (!n || !wallet.spend(n)) return
    props.set({ debt: s.debt - n })
    api.audio.play('economy:coins')
    if (s.debt - n === 0) api.ui.notify('Кредит выплачен полностью! Теперь дом можно расширить.', { icon: '🏠' })
  }
  const build = () => {
    if (!next || s.debt > 0 || s.readyDay >= 0) return
    props.set({ debt: next.cost, readyDay: api.time.dayIndex + 1 })
    api.audio.play('ui:pop')
  }
  const cellar = s.basement ? undefined : cur?.basement
  const dig = () => {
    if (!cellar || s.debt > 0 || s.readyDay >= 0) return
    props.set({ debt: cellar.cost, readyDay: api.time.dayIndex + 1, digging: true })
    api.audio.play('ui:pop')
  }
  const mail = api.services.find('mail:box')
  mail?.letters.value // re-render when letters come
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', width: 'min(460px, 86vw)' }}>
      {mail && (
        <ui.Button secondary onClick={() => api.ui.open('mail:letters')}>
          ✉️ {t('Письма')}
          {mail.waiting() ? ` · ${t('новых')}: ${mail.waiting()}` : ''}
        </ui.Button>
      )}
      <div>
        <div style={{ fontWeight: 800, fontSize: '16px' }}>{cur?.name ?? 'Дом'}</div>
        <div style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>
          Комната {cur?.room.w ?? '?'}×{cur?.room.d ?? '?'} · в кошельке {fmt(bells)} 🪙
        </div>
      </div>
      {s.debt > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          <div>
            Кредит за дом: <b>{fmt(s.debt)} 🪙</b>. Процентов нет, сроков тоже — платите, когда удобно.
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[1000, 10000].map((n) => (
              <ui.Button key={n} secondary disabled={bells < 1} onClick={() => pay(n)}>
                Внести {fmt(Math.min(n, s.debt))}
              </ui.Button>
            ))}
            <ui.Button disabled={bells < 1} onClick={() => pay(s.debt)}>
              Внести {fmt(Math.min(s.debt, bells))}
            </ui.Button>
          </div>
        </div>
      ) : null}
      {s.readyDay >= 0 ? (
        <div style={{ color: 'var(--ui-accent)', fontWeight: 700 }}>🏗 Строители работают — к утру будет {s.digging ? 'подвал' : next?.name.toLowerCase()}.</div>
      ) : next ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ fontSize: '13px' }}>
            Следующий: <b>{next.name}</b>, комната {next.room.w}×{next.room.d}. Кредит {fmt(next.cost)} 🪙.
            {s.debt > 0 && <div style={{ color: 'var(--ui-text-soft)' }}>Сначала выплатите текущий кредит.</div>}
          </div>
          <ui.Button disabled={s.debt > 0} onClick={build}>
            Расширить
          </ui.Button>
        </div>
      ) : (
        <div style={{ fontSize: '13px', color: 'var(--ui-text-soft)' }}>Это самый большой дом. Обставляйте!</div>
      )}
      {cellar && s.readyDay < 0 && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
          <div style={{ fontSize: '13px' }}>
            <b>Подвал</b>, комната {cellar.w}×{cellar.d}. Кредит {fmt(cellar.cost)} 🪙.
          </div>
          <ui.Button disabled={s.debt > 0} onClick={dig}>
            Выкопать
          </ui.Button>
        </div>
      )}
    </div>
  )
}

/** Wall lamps of a room without windows: two on the back wall, one or two on each side (area cells). */
const lampsOf = (p: RoomPlan): Cell[] => {
  const x1 = p.x0 + p.w - 1
  return [
    { x: p.x0 + Math.floor(p.w / 2) - 1, z: p.z0 },
    { x: x1 - 1, z: p.z0 },
    { x: x1, z: p.z0 + 3 },
    { x: x1, z: p.z0 + p.d - 3 },
    { x: p.x0, z: p.z0 + p.d - 2 },
    { x: p.x0 + 2, z: p.z0 + p.d - 1 },
    { x: x1 - 2, z: p.z0 + p.d - 1 },
  ]
}

const onCell = (c: { x: number; z: number } | null, x: number, z: number) => !!c && c.x === x && c.z === z
