/** The island as the meadow reads it: what lies on top of each column, what stands there, what was taken. */
import type { PluginApi } from '@sdk'
import type { MeadowConfig } from './config'
import type { Growing } from './growth'
import { Top, type MeadowGround } from './scatter'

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

/** The island's columns as the meadow reads them (reusing `out`'s arrays when the size matches). */
export function readGround(
  api: PluginApi,
  cfg: MeadowConfig,
  took: ReadonlyMap<number, number>,
  planted: ReadonlySet<number>,
  growing: Growing,
  out?: MeadowGround,
): MeadowGround {
  const w = api.world
  const { sizeX, sizeZ } = w
  const n = sizeX * sizeZ
  const g: MeadowGround =
    out && out.sizeX === sizeX && out.sizeZ === sizeZ
      ? out
      : {
          sizeX,
          sizeZ,
          land: new Int16Array(n),
          top: new Uint8Array(n),
          surface: new Int16Array(n),
          blocked: new Uint8Array(n),
          took: new Uint8Array(n),
          planted: new Uint8Array(n),
          grown: new Uint8Array(n),
          worn: new Uint8Array(n),
        }
  const rocks = api.services.find('boulders:clearance')
  g.rock = rocks ? (x, z, low, high) => rocks.blocked(x, z, 0, low, high) : undefined
  const trails = api.services.find('trails:wear') ?? null
  const blocks = api.registry('blocks')
  const liquid = new Set(blocks.resolve('#core:liquid').map((b) => b.id))
  const lawn = new Set(blocks.resolve(cfg.lawn).map((b) => b.id))
  const beach = new Set(blocks.resolve(cfg.beach).map((b) => b.id))
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      const y = w.surfaceY(x, z)
      g.land[i] = y
      g.surface[i] = 0
      g.blocked![i] = w.blockerAt(x, z) ? 1 : 0
      g.took![i] = took.get(x * 65536 + z) ?? 0
      g.grown![i] = Math.round((growing.get(x * 65536 + z) ?? 1) * 255)
      g.planted![i] = planted.has(x * 65536 + z) ? 1 : 0
      g.worn![i] = trails ? Math.round(trails.at(x, z) * 255) : 0
      let top = y
      while (top < w.height && liquid.has(w.getBlock(x, top, z))) top++
      if (top > y) {
        g.top[i] = Top.Water
        g.surface[i] = top
        continue
      }
      const id = y > 0 ? w.getBlock(x, y - 1, z) : ''
      g.top[i] = lawn.has(id) ? Top.Lawn : beach.has(id) ? Top.Sand : Top.None
    }
  return g
}
