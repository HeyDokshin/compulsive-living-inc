/** The island as the meadow reads it: what lies on top of each column, what stands there, what was taken. */
import type { PluginApi } from '@sdk'
import type { MeadowConfig } from './config'
import type { Growing } from './growth'
import { Top, Water, type MeadowGround } from './land'

/** What was taken from the meadow, planted in it and grows back, by cell (x · 65536 + z). */
export interface Kept {
  took: ReadonlyMap<number, number>
  planted: ReadonlySet<number>
  growing: Growing
  /** Cells kept clear (x + z · sizeX), by who does. */
  cleared: ReadonlyMap<string, ReadonlySet<number>>
}

/** Cells where something stands or lies (flowers, things, furniture): all but those who walk and fly. */
export function standing(api: PluginApi, g: MeadowGround, out?: Uint8Array): Uint8Array {
  const n = g.sizeX * g.sizeZ
  const taken = out && out.length === n ? out.fill(0) : new Uint8Array(n)
  for (const e of api.entities.query('transform')) {
    if (e.biped || e.balloon) continue
    const x = Math.floor(e.transform.x)
    const z = Math.floor(e.transform.z)
    if (x >= 0 && z >= 0 && x < g.sizeX && z < g.sizeZ) taken[x + z * g.sizeX] = 1
  }
  return taken
}

/** Reads the island's columns into `ground`, all of them or one at a time. */
export class GroundReader {
  readonly ground: MeadowGround
  private readonly liquid: ReadonlySet<string>
  private readonly lawn: ReadonlySet<string>
  private readonly beach: ReadonlySet<string>
  private readonly rock: ReadonlySet<string>

  constructor(
    private readonly api: PluginApi,
    cfg: MeadowConfig,
    private readonly kept: Kept,
    /** What was read before, to write over if the island is of the same size. */
    was?: MeadowGround,
  ) {
    const { sizeX, sizeZ } = api.world
    const n = sizeX * sizeZ
    this.ground =
      was && was.sizeX === sizeX && was.sizeZ === sizeZ
        ? was
        : {
            sizeX,
            sizeZ,
            land: new Int16Array(n),
            top: new Uint8Array(n),
            surface: new Float32Array(n),
            water: new Uint8Array(n),
            blocked: new Uint8Array(n),
            took: new Uint8Array(n),
            planted: new Uint8Array(n),
            grown: new Uint8Array(n),
            worn: new Uint8Array(n),
          }
    const rocks = api.services.find('boulders:clearance')
    this.ground.rock = rocks ? (x, z, r, low, high) => rocks.blocked(x, z, r, low, high) : undefined
    const blocks = api.registry('blocks')
    const ids = (tag: string) => new Set(blocks.resolve(tag).map((b) => b.id))
    this.liquid = ids('#core:liquid')
    this.lawn = ids(cfg.lawn)
    this.beach = ids(cfg.beach)
    this.rock = ids(cfg.rock)
  }

  /** The whole island. */
  all(): void {
    const { sizeX, sizeZ } = this.ground
    for (let z = 0; z < sizeZ; z++) for (let x = 0; x < sizeX; x++) this.column(x, z)
  }

  /** One column. */
  column(x: number, z: number): void {
    const { ground: g, api, kept } = this
    const w = api.world
    const i = x + z * g.sizeX
    const key = x * 65536 + z
    const y = w.surfaceY(x, z)
    g.land[i] = y
    g.surface[i] = 0
    g.water[i] = Water.None
    g.blocked![i] = w.blockerAt(x, z) ? 1 : this.clear(i) ? 2 : 0
    g.took![i] = kept.took.get(key) ?? 0
    g.grown![i] = Math.round((kept.growing.get(key) ?? 1) * 255)
    g.planted![i] = kept.planted.has(key) ? 1 : 0
    g.worn![i] = this.wear(x, z)
    if (y < w.height && this.liquid.has(w.getBlock(x, y, z))) {
      g.top[i] = Top.Water
      g.surface[i] = api.render.water.surfaceAt(x, z) ?? y
      const kind = api.services.get('terrain:water').kindAt(x, z)
      g.water[i] = kind === 'pond' ? Water.Pond : kind === 'river' ? Water.River : Water.Sea
      return
    }
    const id = y > 0 ? w.getBlock(x, y - 1, z) : ''
    g.top[i] = this.lawn.has(id) ? Top.Lawn : this.beach.has(id) ? Top.Sand : this.rock.has(id) ? Top.Bare : Top.None
  }

  private clear(i: number): boolean {
    for (const cells of this.kept.cleared.values()) if (cells.has(i)) return true
    return false
  }

  private wear(x: number, z: number): number {
    const trails = this.api.services.find('trails:wear')
    return trails ? Math.round(trails.at(x, z) * 255) : 0
  }

  /** The trails are worn otherwise: each cell where they are. */
  worn(changed: (x: number, z: number) => void): void {
    const { sizeX, sizeZ, worn } = this.ground
    for (let z = 0; z < sizeZ; z++)
      for (let x = 0; x < sizeX; x++) {
        const now = this.wear(x, z)
        if (worn![x + z * sizeX] === now) continue
        worn![x + z * sizeX] = now
        changed(x, z)
      }
  }
}
