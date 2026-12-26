/** The island's columns as the placement of the rocks reads them. */
import type { PluginApi } from '@sdk'
import type { Config } from './config'
import type { Rect } from './field'
import { stonesOf } from './places'
import type { Ground } from './sites'

/** What takes at least this many columns each way is a building, not a piece of furniture. */
const BUILDING = 3
/** What is higher than this over the ground does not lie on it (blocks). */
const OVER = 1

export function emptyGround(sizeX: number, sizeZ: number): Ground {
  const n = sizeX * sizeZ
  return {
    sizeX,
    sizeZ,
    land: new Int16Array(n),
    water: new Int16Array(n),
    sand: new Uint8Array(n),
    blocked: new Uint8Array(n),
    kept: new Uint8Array(n),
    made: new Uint8Array(n),
  }
}

/** What the places of the island make of its stones (nothing on an island from before there were any). */
export function readPlaces(api: PluginApi, cfg: Config, g: Ground): void {
  const zones = api.services.find('terrain:zones')
  if (!zones) return
  const w = api.world
  const rock = new Set(
    api
      .registry('blocks')
      .resolve('#core:rock')
      .map((b) => b.id),
  )
  const bare = (x: number, z: number) => rock.has(w.getBlock(x, w.surfaceY(x, z) - 1, z))
  g.place = stonesOf(g.sizeX, g.sizeZ, zones, { at: bare, more: cfg.looseOnRock }, cfg.places, cfg.about)
}

/** All there is about a column, in one number. */
const column = (g: Ground, i: number): number =>
  g.land[i]! | (g.water[i]! << 9) | (g.sand[i]! << 18) | (g.blocked[i]! << 19) | (g.kept[i]! << 20) | (g.made[i]! << 21)

/** Read the columns of `at` (cut to the island) into `g`: which of them are different now, or null. */
export function readGround(api: PluginApi, cfg: Config, g: Ground, at: Rect): Rect | null {
  const w = api.world
  const { sizeX, sizeZ } = g
  const x0 = Math.max(0, at.x0)
  const z0 = Math.max(0, at.z0)
  const x1 = Math.min(sizeX, at.x1)
  const z1 = Math.min(sizeZ, at.z1)
  const wide = x1 - x0
  const was = new Uint32Array(wide * (z1 - z0))
  for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) was[x - x0 + (z - z0) * wide] = column(g, x + z * sizeX)
  const blocks = api.registry('blocks')
  const ids = (what: string) => new Set(blocks.resolve(what).map((b) => b.id))
  const liquid = ids('#core:liquid')
  const beach = ids(cfg.beachBlocks)
  const natural = ids(cfg.cliffBlocks)
  const paved = ids(cfg.keepBlocks)
  const holes = api.services.find('tools:holes')
  const trails = api.services.find('trails:wear')
  const land = api.services.find('landscaping:ground')
  const cell = { x: 0, y: 0, z: 0 }
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      const block = y > 0 ? w.getBlock(x, y - 1, z) : ''
      g.land[i] = y
      g.sand[i] = beach.has(block) ? 1 : 0
      let top = y
      while (top < w.height && liquid.has(w.getBlock(x, top, z))) top++
      g.water[i] = top > y ? top : 0
      g.blocked[i] = w.blockerAt(x, z) || holes?.at(x, z) ? 1 : 0
      cell.x = x
      cell.y = y
      cell.z = z
      g.kept[i] = paved.has(block) || (trails?.at(x, z) ?? 0) >= cfg.keepWorn || api.hooks.run('place:blocked', false, cell) ? 1 : 0
      // (its topmost block may be anything: a path along the brink)
      let wall = y - 2
      while (wall > y - 1 - cfg.cliffHeight && wall >= 0 && natural.has(w.getBlock(x, wall, z))) wall--
      g.made[i] = wall > y - 1 - cfg.cliffHeight || land?.raised(x, z) ? 1 : 0
    }
  const keep = (ax: number, az: number, bx: number, bz: number) => {
    for (let z = Math.max(z0, az); z < Math.min(z1, bz); z++) for (let x = Math.max(x0, ax); x < Math.min(x1, bx); x++) g.kept[x + z * sizeX] = 1
  }
  for (const e of api.entities.query('transform')) {
    const t = e.transform
    // (who walks makes way, and what flies by is not on the ground)
    if (e.biped || (!e.blocker && t.y > w.surfaceY(t.x, t.z) + OVER)) continue
    const across = e.blocker?.w ?? 1
    const deep = e.blocker?.d ?? 1
    // what lies there, and the ground round a building: its door, its porch
    const round = Math.min(across, deep) >= BUILDING ? cfg.keepBuildings : 0
    const ax = Math.floor(t.x - across / 2 + 0.001)
    const az = Math.floor(t.z - deep / 2 + 0.001)
    keep(ax - round, az - round, ax + across + round, az + deep + round)
  }
  let changed: Rect | null = null
  for (let z = z0; z < z1; z++)
    for (let x = x0; x < x1; x++) if (was[x - x0 + (z - z0) * wide] !== column(g, x + z * sizeX)) changed = widen(changed, x, z, x + 1, z + 1)
  return changed
}

/** A rectangle that holds `r` and these columns too. */
export function widen(r: Rect | null, x0: number, z0: number, x1: number, z1: number): Rect {
  if (!r) return { x0, z0, x1, z1 }
  r.x0 = Math.min(r.x0, x0)
  r.z0 = Math.min(r.z0, z0)
  r.x1 = Math.max(r.x1, x1)
  r.z1 = Math.max(r.z1, z1)
  return r
}
