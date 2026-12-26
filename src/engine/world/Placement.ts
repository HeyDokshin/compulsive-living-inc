import type { Entities } from '../ecs/Entities'
import type { BlockDef, Entity, GameHooks } from '../types'
import type { Hooks } from '../events/Hooks'
import type { Registry } from '../registry/Registry'
import { Blockers } from './Blockers'
import { faultAt, isBuilding, mainland, NO_GROUND, relaxSteps, ringSearch, Use, type Relaxable, type SiteRules, type SiteShape } from './siteRules'
import { regrowPlot } from './plot'
import type { VoxelWorld } from './VoxelWorld'

/** What to find a place for. */
export interface SiteSpec extends SiteShape {
  /** Top blocks it may stand on: block ids and `#tags` (any ground by default). */
  ground?: readonly string[]
}

export interface Site {
  /** The back left cell, and the height it stands at. */
  x: number
  z: number
  y: number
}

/**
 * What a component makes of its entities: `building` — a one-cell thing with a ring of its own
 * (bigger blockers are buildings anyway), `wild` — in nobody's way (weeds): a building takes its
 * place, `body` — someone who walks.
 */
export type SiteMark = 'building' | 'wild' | 'body'

/** What became of a building asked to grow: it was the right size, grew where it stood, went elsewhere, or found no room (and stays as it was). */
export type Grown = 'same' | 'grown' | 'moved' | 'stuck'

/** The height a thing would stand at in a cell, or null if it can't go there. */
export type Fits = (x: number, z: number, spec?: SiteSpec) => number | null

/** How far around its middle a body reaches into neighbouring cells (blocks). */
const BODY = 0.3
const ANY: SiteSpec = {}
/** How near a grown building is looked a place for when the rules do not say. */
const GROW_REACH = 12

/**
 * The placement rules (`siteRules.ts`) against the island as it is now: its ground and everything on
 * it. Every question looks at the entities again (a few hundred at most); the ground is only read
 * again after it changed. Always the island, also while the player is in a room.
 */
export class Placement {
  private map = { sizeX: 0, sizeZ: 0, stand: new Int16Array(0), top: new Uint16Array(0), use: new Uint8Array(0) }
  /** How many cells of the island one can stand on. */
  private dry = 0
  /** Where one can walk to from most of the island. */
  private reach: Uint8Array = new Uint8Array(0)
  private chunks: unknown = null
  private version = -1
  private marks = new Map<string, SiteMark>()
  /** Cells where no building is put while there is room elsewhere, by who keeps them. */
  private kept = new Map<string, (x: number, z: number) => boolean>()
  /** Solid per palette number (255 unknown yet). */
  private solid = new Uint8Array(0)
  /** Which palette numbers a `ground` list matches. */
  private grounds = new Map<string, Map<number, boolean>>()
  private cellCtx = { x: 0, y: 0, z: 0 }
  /** Those who walk are not in the way just now: a building that grows moves them before its door. */
  private aside = false

  constructor(
    private island: VoxelWorld,
    private blocks: Registry<BlockDef>,
    private entities: Entities,
    private hooks: Hooks<GameHooks>,
    private rules: () => SiteRules & { relax: readonly Relaxable[]; growReach?: number },
    /** Where the player comes back to when they leave the room they are in. */
    private back: () => { x: number; z: number } | null,
  ) {
    blocks.onChange(() => {
      this.solid = new Uint8Array(0)
      this.grounds.clear()
      this.version = -1
    })
  }

  /** The island's size in cells. */
  get sizeX(): number {
    return this.island.sizeX
  }
  get sizeZ(): number {
    return this.island.sizeZ
  }

  /** How many cells of the island one can stand on: what is strewn over it is counted by this, not per island. */
  get land(): number {
    this.readIfChanged()
    return this.dry
  }

  /** Say what entities with a component are (see `SiteMark`). Returns the undo. */
  mark(component: string, as: SiteMark): () => void {
    this.marks.set(component, as)
    return () => void this.marks.delete(component)
  }

  /** Keep buildings the game looks a place for off these cells (`null`: no longer). The player builds there as anywhere. */
  keep(id: string, cells: ((x: number, z: number) => boolean) | null): void {
    if (cells) this.kept.set(id, cells)
    else this.kept.delete(id)
  }

  /** The height a thing would stand at with its back left cell at (x, z), or null if it can't go there. */
  fits(x: number, z: number, spec: SiteSpec = ANY): number | null {
    this.survey()
    return this.ask(x, z, spec, [])
  }

  /**
   * The nearest place to a cell, looking in rings from `from` to `to` cells away; if there is none,
   * with the rules let go one by one (`relax`).
   */
  find(near: { x: number; z: number }, spec: SiteSpec = ANY, from = 0, to = Math.max(this.island.sizeX, this.island.sizeZ)): Site | null {
    return this.relax((fits) => {
      const c = ringSearch(Math.floor(near.x), Math.floor(near.z), from, to, (x, z) => fits(x, z, spec) !== null)
      return c && { x: c.x, z: c.z, y: fits(c.x, c.z, spec)! }
    })
  }

  /**
   * Look for a place in one's own way: `attempt` gets a `fits` with all the rules; as long as it
   * returns null, it is asked again with rules let go one by one. The island is looked at once,
   * before the first try: put nothing on it until a place is found.
   */
  relax<T>(attempt: (fits: Fits) => T | null): T | null {
    this.survey()
    const steps = relaxSteps(this.rules().relax)
    for (const anywhere of [false, true])
      for (const relaxed of steps) {
        const got = attempt((x, z, spec = ANY) => (anywhere || (this.reachable(x, z, spec) && !this.isKept(x, z, spec)) ? this.ask(x, z, spec, relaxed) : null))
        if (got !== null) return got
      }
    return null
  }

  /** Buildings and people are to be walked to. */
  private reachable(x: number, z: number, spec: SiteSpec): boolean {
    if (!isBuilding(spec) && !spec.anywhere) return true
    return this.reach[x + z * this.map.sizeX] === 1
  }

  private isKept(x: number, z: number, spec: SiteSpec): boolean {
    if (!this.kept.size || !isBuilding(spec)) return false
    const { w = 1, d = 1 } = spec
    for (const cells of this.kept.values()) if (cells(x, z) || cells(x + w - 1, z) || cells(x, z + d - 1) || cells(x + w - 1, z + d - 1)) return true
    return false
  }

  /** Take the wild things (weeds…) off a plot about to be built on, and out of its ring. */
  clear(site: { x: number; z: number }, spec: SiteShape): void {
    const r = isBuilding(spec) ? this.rules().clearance : 0
    const x1 = site.x + (spec.w ?? 1) + r
    const z1 = site.z + (spec.d ?? 1) + (spec.front ?? 0) + r
    for (const e of [...this.entities.world.with('transform')]) {
      const { x, z } = e.transform
      if (x >= site.x - r && x < x1 && z >= site.z - r && z < z1 && this.markOf(e) === 'wild') this.entities.despawn(e)
    }
  }

  /**
   * A building that stands on a bigger plot than when the island was saved: it grows in place, its front where it
   * was, if the ground there is free; otherwise it goes to the nearest place that is. Nothing of the player's is
   * moved or taken, and no tree is felled for it: only weeds on the new plot go, as under any new building.
   */
  grow(e: Entity, now: { w: number; d: number; h: number }, spec: SiteSpec = ANY): Grown {
    const was = e.blocker
    const at = e.transform
    if (!was || !at || (was.w === now.w && was.d === now.d)) return 'same'
    const mid = regrowPlot(at, { w: was.w ?? 1, d: was.d ?? 1 }, now)
    const want = { x: Math.round(mid.x - now.w / 2), z: Math.round(mid.z - now.d / 2) }
    // the building itself is not in its own way: it is off the island while a place is looked for
    this.entities.unset(e, 'blocker')
    this.entities.unset(e, 'transform')
    // whoever stands there steps aside: they are put before its door afterwards
    this.aside = true
    // where it stands it needs only free, level ground under it: it was let stand this near its neighbours once
    // already, what has been put by its walls since stays there, and a path trodden to its door is ground enough
    // (the rules still keep it `gap` cells from other houses, and one-cell buildings out of its doorway)
    const { apart: _apart, front: _front, ground: _ground, ...bare } = spec
    const here = this.relax((fits) => fits(want.x, want.z, { ...bare, stood: true }))
    // else a few steps away, where the paths to it still lead, before anywhere on the island
    const site =
      here !== null
        ? { ...want, y: here }
        : (this.find(want, { ...bare, front: spec.front }, 1, this.rules().growReach ?? GROW_REACH) ?? this.find(want, spec, 0))
    this.aside = false
    if (!site) {
      this.entities.set(e, 'transform', at)
      this.entities.set(e, 'blocker', was)
      return 'stuck'
    }
    this.clear(site, spec)
    at.x = site.x + now.w / 2
    at.y = site.y
    at.z = site.z + now.d / 2
    this.entities.set(e, 'transform', at)
    this.entities.set(e, 'blocker', now)
    for (const body of this.entities.world.with('transform')) {
      const t = body.transform
      if (this.markOf(body) !== 'body' || t.x < site.x - BODY || t.x > site.x + now.w + BODY || t.z < site.z - BODY || t.z > site.z + now.d + BODY) continue
      t.z = site.z + now.d + 0.5
      t.y = site.y
    }
    return site.x === want.x && site.z === want.z ? 'grown' : 'moved'
  }

  private ask(x: number, z: number, spec: SiteSpec, relaxed: readonly Relaxable[]): number | null {
    const test = (cx: number, cy: number, cz: number) => this.onGround(cx, cz, spec.ground) && this.open(cx, cy, cz)
    return faultAt(this.map, x, z, spec, this.rules(), relaxed, test, this.open) === null ? this.map.stand[x + z * this.map.sizeX]! : null
  }

  /** Nothing in the way of feet there: no hole, no furniture… */
  private open = (x: number, y: number, z: number): boolean => {
    const c = this.cellCtx
    c.x = x
    c.y = y
    c.z = z
    return !this.hooks.run('movement:blocked', false, c)
  }

  private onGround(x: number, z: number, ground: readonly string[] | undefined): boolean {
    if (!ground) return true
    const key = ground.join()
    let known = this.grounds.get(key)
    if (!known) this.grounds.set(key, (known = new Map()))
    const num = this.map.top[x + z * this.map.sizeX]!
    let ok = known.get(num)
    if (ok === undefined) {
      const id = this.island.palette.id(num)
      known.set(num, (ok = ground.some((g) => (g.startsWith('#') ? this.blocks.isTagged(id, g) : g === id))))
    }
    return ok
  }

  private markOf(e: Entity): SiteMark | undefined {
    for (const [c, as] of this.marks) if (c in e) return as
    return undefined
  }

  private readIfChanged(): void {
    const v = this.island
    let version = 0
    for (const c of v.chunks) version += c.version
    if (this.chunks !== v.chunks || this.version !== version) this.readGround()
    this.chunks = v.chunks
    this.version = version
  }

  /** Bring the map up to date with the island. */
  private survey(): void {
    this.readIfChanged()
    this.map.use.fill(0)
    for (const e of this.entities.world.with('transform')) {
      const { x, z } = e.transform
      const mark = this.markOf(e)
      if (e.blocker) {
        const house = !e.blocker.loose && (e.blocker.w ?? 1) * (e.blocker.d ?? 1) > 1
        const flags = house ? Use.Thing | Use.Building | Use.House : mark === 'building' ? Use.Thing | Use.Building : Use.Thing
        for (const [cx, cz] of Blockers.footprint(e)) this.use(cx, cz, flags)
      } else if (mark === 'body') {
        if (!this.aside) this.body(x, z)
      } else this.use(Math.floor(x), Math.floor(z), mark === 'wild' ? Use.Wild : Use.Thing)
    }
    const back = this.back()
    if (back && !this.aside) this.body(back.x, back.z)
  }

  /** A body stands in every cell it reaches into. */
  private body(x: number, z: number): void {
    for (let cz = Math.floor(z - BODY); cz <= Math.floor(z + BODY); cz++)
      for (let cx = Math.floor(x - BODY); cx <= Math.floor(x + BODY); cx++) this.use(cx, cz, Use.Body)
  }

  private use(x: number, z: number, flags: number): void {
    const m = this.map
    if (x >= 0 && z >= 0 && x < m.sizeX && z < m.sizeZ) m.use[x + z * m.sizeX]! |= flags
  }

  private readGround(): void {
    const v = this.island
    const n = v.sizeX * v.sizeZ
    if (this.map.use.length !== n) {
      this.map.stand = new Int16Array(n)
      this.map.top = new Uint16Array(n)
      this.map.use = new Uint8Array(n)
    }
    const m = this.map
    m.sizeX = v.sizeX
    m.sizeZ = v.sizeZ
    this.dry = 0
    for (let z = 0; z < m.sizeZ; z++)
      for (let x = 0; x < m.sizeX; x++) {
        const i = x + z * m.sizeX
        let y = v.height - 1
        while (y >= 0 && !this.isSolid(v.get(x, y, z))) y--
        // something that isn't solid on top of the ground (water, above all): not a place to stand
        m.stand[i] = y < 0 || v.get(x, y + 1, z) !== 0 ? NO_GROUND : y + 1
        m.top[i] = y < 0 ? 0 : v.get(x, y, z)
        if (m.stand[i] !== NO_GROUND) this.dry++
      }
    this.reach = mainland(m, this.rules().step)
  }

  private isSolid(num: number): boolean {
    if (num === 0) return false
    if (num >= this.solid.length) {
      const grown = new Uint8Array(Math.max(this.island.palette.size, num + 1)).fill(255)
      grown.set(this.solid)
      this.solid = grown
    }
    let k = this.solid[num]!
    if (k === 255) this.solid[num] = k = (this.blocks.get(this.island.palette.id(num))?.solid ?? true) ? 1 : 0
    return k === 1
  }
}
