/**
 * The museum you walk around in: a lobby and halls, each a room of its own (`api.interiors`) built from its text plan in
 * `museum:layouts` — invisible blocks to walk on and into, the walls, floors and lamps drawn by the rooms kit, the cases
 * and whoever is in them by `exhibition.ts`. Doors lead from the lobby to the halls and back, and out to the island.
 */
import type { Entity, PluginApi, Services } from '@sdk'
import { keepSeat, type Prop, type Seat } from '@shared/seatedKeeper'
import { exhibition, type Exhibition } from './exhibition'
import { furniture, type Furniture } from './furniture'
import type { HallConfig } from './hallConfig'
import { LayoutSchema, type LayoutDef } from './hallLook'
import { ALL_HALL_IDS, HALL_ID } from './halls'
import { floorBlock, parseHall, WALLS, type Cell, type HallPlan, type Side } from './layout'
import { setupLooking } from './looking'
import { itemsOf, onShow, type OnShowOptions } from './onShow'
import { PLAIN, StandSchema, type StandDef } from './stands'

type Shell = ReturnType<Services['rooms:kit']['build']>

declare module '@sdk' {
  interface Registries {
    'museum:layouts': LayoutDef
    'museum:stands': StandDef
  }
}

interface Spot {
  x: number
  y: number
  z: number
}

export interface Hall {
  plan(hallId?: string): HallPlan | null
  /** Where the player appears inside (world coordinates), coming in from `from` (another hall; none: from the island). */
  entrance(hallId?: string, from?: string | null): (Spot & { rotY: number }) | null
  /** Where to put someone standing in a wall or a case of the current hall (its entrance); null if they're fine. */
  freeSpot(x: number, z: number): Spot | null
  /** Build the room's voxels (on the way in, or loading a save made inside). */
  build(): void
  /** Exhibits changed (a donation): rebuild them next time they are seen. */
  refresh(): void
  /** Mira at the desk, or null: not in the lobby, or she is wanted elsewhere. */
  curator(): Entity | null
}

/** Her pen as she writes: its nib on the page, and the feather aside of her cheek. */
const PEN: Prop = { model: 'administration:quill', at: [-0.87, -1, 1.15], turn: [0.51, -0.69, 0.61], scale: 12 / 16 }

/** Where (x, z) is in a list of cells, -1 if nowhere (no closure: asked every frame). */
const cellIndex = (cells: readonly Cell[], x: number, z: number): number => {
  for (let i = 0; i < cells.length; i++) if (cells[i]!.x === x && cells[i]!.z === z) return i
  return -1
}

const ASIDE = [
  [0, 1],
  [1, 0],
  [0, -1],
  [-1, 0],
] as const

/** How many blocks a case fills up: clicks land on all of it. */
const blocksHigh = (s: StandDef) => Math.max(1, Math.ceil(s.high + Math.max(s.glass, s.cabinet?.high ?? 0) - 0.2))

export function setupHall(
  api: PluginApi,
  cfg: HallConfig,
  opts: OnShowOptions & {
    onDesk: (actor: Entity) => void
    /** The hall's size from its layout (cells, walls included): the room is defined that big. */
    size: (hallId: string, w: number, d: number) => void
  },
): Hall {
  const layouts = api.createRegistry<LayoutDef>('museum:layouts', LayoutSchema)
  const stands = api.createRegistry<StandDef>('museum:stands', StandSchema)
  const hallSet = new Set(ALL_HALL_IDS)
  const inside = () => !!api.interiors.current && hallSet.has(api.interiors.current)
  const activeHallId = () => (inside() ? api.interiors.current! : HALL_ID)
  const area = (hallId = activeHallId()) => api.interiors.area(hallId)
  const layout = (hallId = activeHallId()) => layouts.get(hallId) ?? undefined
  const standOf = (p: HallPlan, of: string) => stands.get(p.cases[of]!.stand) ?? PLAIN
  const plans = new Map<string, HallPlan>()
  const sized = new Map<string, string>()
  const getPlan = (hallId = activeHallId()): HallPlan | null => {
    const l = layout(hallId)
    if (!l) return null
    let plan = plans.get(hallId) ?? null
    if (!plan) {
      try {
        plan = parseHall(l.rows, l)
        plans.set(hallId, plan)
      } catch (e) {
        api.log.error(String(e))
        return null
      }
    }
    // the room is as big as its layout (before anyone goes in: the room's world is made that big)
    const key = `${plan.width}x${plan.depth}`
    if (sized.get(hallId) !== key) {
      sized.set(hallId, key)
      opts.size(hallId, plan.width, plan.depth)
    }
    return plan
  }
  const syncPlans = () => {
    for (const id of ALL_HALL_IDS) getPlan(id)
  }
  api.events.on('content:loaded', syncPlans)
  syncPlans()
  // Editing the layout file rebuilds the hall live (dev hot reload).
  let live = false
  let rebuildRoom = false
  api.events.on('session:started', () => (live = true))
  layouts.onChange(() => {
    plans.clear()
    syncPlans()
    rebuildRoom = live && inside()
  })
  stands.onChange(() => (rebuildRoom = live && inside()))

  // --- voxels -----------------------------------------------------------------------------------
  const build = () => {
    const l = layout()
    const p = getPlan()
    if (!l || !p) return
    const w = api.world
    const a = area()
    const F = cfg.floorY
    const set = (x: number, y: number, z: number, id: string) => {
      if (w.getBlock(x, y, z) !== id) w.setBlock(x, y, z, id)
    }
    for (let z = 0; z < a.d; z++) {
      for (let x = 0; x < a.w; x++) {
        const ch = x < p.width && z < p.depth ? p.at(x, z) : ' '
        const of = p.caseAt(x, z)
        const high = of ? blocksHigh(standOf(p, of)) : 0
        for (let y = F; y < w.height; y++) {
          const h = y - F
          let id = w.AIR
          if (ch !== ' ') {
            if (!h) id = floorBlock(p.floorOf(x, z), l.floors)
            else if (WALLS.includes(ch)) id = h <= cfg.wallHeight ? l.blocks.wall : w.AIR
            else if (h <= high) id = l.blocks.pedestal
            else if (h === 1 && ch === 'R') id = l.blocks.desk
          }
          set(a.x + x, y, a.z + z, id)
        }
      }
    }
    clear()
    dirty = true
    if (p.curator) seat = { x: a.x + p.curator.x, z: a.z + p.curator.z, rotY: 0 }
    keeper.greet()
    showShell() // (a save made in here loads without `interior:changed`)
  }

  // The look: walls, floors, windows, doors, lamps, the bodies of the cases — the rooms kit over the invisible blocks.
  let shell: Shell | null = null
  const low = (side: Side) => shell?.low(side) ?? false
  const hideShell = () => {
    shell?.dispose()
    shell = null
  }
  const showShell = () => {
    hideShell()
    const l = layout()
    const p = getPlan()
    if (!l || !p || !inside()) return
    const a = area()
    const cells = (test: (ch: string, x: number, z: number) => boolean) => {
      const out: Cell[] = []
      for (let z = 0; z < p.depth; z++) for (let x = 0; x < p.width; x++) if (test(p.at(x, z), x, z)) out.push({ x: a.x + x, z: a.z + z })
      return out
    }
    const floors = l.look.floors
    const used = new Map<string, Cell[]>()
    for (const { of } of p.runs) used.set(of, [])
    const bodies = [...used.keys()].map((of) => {
      const { body, top, high } = standOf(p, of)
      return { cells: cells((_, x, z) => p.caseAt(x, z) === of), body, top, height: high }
    })
    shell = api.services.get('rooms:kit').build({
      box: { x0: a.x, z0: a.z, w: p.width, d: p.depth },
      floorY: cfg.floorY + 1,
      height: cfg.wallHeight,
      doors: cells((ch) => ch === 'D' || ch in l.doors),
      windows: cells((ch) => ch === 'w'),
      look: {
        wall: l.look.wall,
        wainscot: l.look.wainscot,
        floor: floors['.'] ?? l.look.wall,
        trim: l.look.trim,
        door: l.look.door,
        curtain: l.look.curtain,
        mat: l.look.mat,
      },
      floorAt: (x, z) => floors[p.floorOf(x - a.x, z - a.z)] ?? null,
      ...l.room,
      lamps: l.room.lamps?.map(([x, z]) => ({ x: a.x + x, z: a.z + z })),
      builtIns: [...bodies, { cells: cells((ch) => ch === 'R'), body: l.look.desk, top: l.look.deskTop, height: 1 }],
    })
  }

  // Cases, decor and the desk can't be walked into (a plinth is one block: it would be climbable).
  api.hooks.tap('movement:blocked', (b, { x, y, z }) => {
    if (b) return b
    const p = getPlan()
    const a = area()
    if (!p || x < a.x || z < a.z || x >= a.x + p.width || z >= a.z + p.depth) return false
    return p.blocked.has(`${Math.floor(x - a.x)},${Math.floor(z - a.z)}`) && y > cfg.floorY && y <= cfg.floorY + cfg.wallHeight
  })
  // what went out of sight with a wall lets clicks through
  api.world.pickThrough((x, y, z) => {
    if (y <= cfg.floorY + 1 || !shell) return false
    const p = getPlan()
    const a = area()
    if (!p || !p.caseAt(x - a.x, z - a.z)) return false
    for (const r of p.runs) if (x - a.x >= r.x0 && x - a.x < r.x1 && z - a.z >= r.z0 && z - a.z < r.z1) return r.wall !== null && low(r.wall)
    return false
  })

  // --- exhibits -----------------------------------------------------------------------------------
  const show = onShow(
    () => api.services.get('collection:catalog'),
    () => cfg.elsewhere,
    opts,
  )
  let dirty = true
  /** The plan the places were given out for. */
  let seated: HallPlan | null = null
  let exhibits: Exhibition | null = null
  let stuff: Furniture | null = null
  /** Mira, and her place in the hall one is in, if it has one. */
  const keeper = keepSeat(api, 'mira', cfg.curator, PEN)
  let seat: Seat | null = null
  const clear = () => {
    exhibits?.dispose()
    stuff?.dispose()
    keeper.leave()
    exhibits = stuff = seated = seat = null
  }
  const seatIn = (p: HallPlan) => {
    show.seat(p, activeHallId())
    seated = p
  }
  api.onDispose(() => (hideShell(), clear()))
  api.config.onChange(() => (dirty = true))
  // The hall exists only while you're in it (its world is made fresh each time you go in).
  api.events.on('interior:changed', ({ id }) => {
    clear()
    if (id && hallSet.has(id)) return build()
    hideShell()
  })
  const rebuildExhibits = () => {
    dirty = false
    exhibits?.dispose()
    exhibits = null
    const l = layout()
    const p = getPlan()
    if (!l || !p) return
    seatIn(p)
    exhibits = exhibition(
      api,
      cfg,
      p,
      area(),
      (id) => stands.get(id),
      (of, cell) => itemsOf(show.at(of, cell)),
      l.props.plaque,
      l.look,
    )
    stuff ??= furniture(api, cfg, l, p, area())
  }

  api.systems.add({
    id: 'curator',
    phase: 'frame',
    after: ['cutscene:shot'], // (a talk turns her about whole: she stays in her chair)
    run: ({ dt }) => {
      const pl = api.entities.player()
      if (seat && pl) keeper.update(dt, seat, cfg.floorY + 1, pl.transform)
    },
  })
  api.systems.add({
    id: 'hall',
    phase: 'render',
    run: ({ dt }) => {
      if (rebuildRoom) {
        rebuildRoom = false
        build()
      }
      if (!inside()) return
      if (dirty) rebuildExhibits()
      exhibits?.update(dt, low, (1 + Math.cos((api.time.sunHour / 24) * Math.PI * 2)) / 2)
      stuff?.update()
    },
  })

  // --- inside: through the doors, the desk, looking at exhibits ---------------------------------------
  const entrance: Hall['entrance'] = (hallId = HALL_ID, from = null) => {
    const p = getPlan(hallId)
    if (!p) return null
    const a = area(hallId)
    const { x, z, rotY } = p.ways.find((w) => w.to === from)?.spawn ?? p.spawn
    return { x: a.x + x, y: cfg.floorY + 1, z: a.z + z, rotY }
  }
  api.systems.add({
    id: 'hallDoor',
    phase: 'update',
    run: () => {
      if (!inside() || api.interiors.changing) return
      const p = getPlan()
      const pl = api.entities.player()
      if (!p || !pl) return
      const a = area()
      const x = Math.floor(pl.transform.x) - a.x
      const z = Math.floor(pl.transform.z) - a.z
      if (cellIndex(p.doors, x, z) >= 0) {
        api.interiors.exit(pl) // out of the door, facing away from it
        api.audio.play('ui:close')
        return
      }
      for (const way of p.ways) {
        if (cellIndex(way.cells, x, z) < 0) continue
        const at = entrance(way.to, activeHallId())
        if (!at) return
        api.interiors.enter(way.to, pl, at)
        api.audio.play('ui:open')
        return
      }
    },
  })
  setupLooking(api, cfg, {
    inside,
    at: (x, z) => {
      const p = getPlan()
      if (!p) return null
      const a = area()
      const of = p.caseAt(x - a.x, z - a.z)
      if (!of) return null
      if (seated !== p) seatIn(p)
      const cells = p.slots[of]!
      let i = cellIndex(cells, x - a.x, z - a.z)
      // the back of a case: whoever is in front of it
      for (let k = 0; i < 0 && k < ASIDE.length; k++) i = cellIndex(cells, x - a.x + ASIDE[k]![0], z - a.z + ASIDE[k]![1])
      return i < 0 ? null : show.at(of, i)
    },
    onDesk: opts.onDesk,
  })

  return {
    plan: getPlan,
    entrance,
    freeSpot: (x, z) => {
      const p = getPlan()
      if (!p) return null
      const a = area()
      const [cx, cz] = [Math.floor(x - a.x), Math.floor(z - a.z)]
      const out = cx < 0 || cz < 0 || cx >= p.width || cz >= p.depth
      return out || p.blocked.has(`${cx},${cz}`) ? { x: a.x + p.spawn.x, y: cfg.floorY + 1, z: a.z + p.spawn.z } : null
    },
    build,
    refresh: () => {
      dirty = true
      seated = null
    },
    curator: () => keeper.sitting,
  }
}
