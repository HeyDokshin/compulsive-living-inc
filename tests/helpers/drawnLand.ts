/** The island's ground as it is drawn: every chunk of a headless game meshed, and what `api.render.ground.lift` would say there. */
import { EngineConfigSchema } from '../../src/engine/engineConfig'
import type { HeadlessGame } from '../../src/engine/headless/HeadlessGame'
import type { BlockAtlas } from '../../src/engine/render/BlockAtlas'
import type { ChunkRenderer } from '../../src/engine/render/ChunkRenderer'
import { IslandHills } from '../../src/engine/render/IslandHills'
import { landParams } from '../../src/engine/render/look'
import { sliceHillField, type HillField } from '../../src/engine/world/land/hills'
import { LAND_PAD, meshLand } from '../../src/engine/world/land/landMesher'
import { shelvesNear } from '../../src/engine/world/land/shelf'

export function drawnLand(g: HeadlessGame) {
  const world = g.world.island
  const blocks = g.registries.get('blocks')
  const n = world.palette.size + 1
  const table = { kind: new Uint8Array(n), tiles: new Float32Array(n * 24), liquid: new Uint8Array(n) }
  for (let b = 1; b < world.palette.size; b++) {
    table.kind[b] = 1
    table.liquid[b] = blocks.isTagged(world.palette.id(b), '#core:liquid') ? 1 : 0
  }
  const terrain = EngineConfigSchema.parse({}).render.terrain
  const round = landParams(terrain)!
  const island = { world, round, hills: null as HillField | null, shelves: new Float32Array(0) }
  const blockers = g.entities.world.with('blocker', 'transform')
  const hills = new IslandHills(island as unknown as ChunkRenderer, { table } as unknown as BlockAtlas, blockers)
  hills.sync(false, terrain, g.worldConfig.seed, (id) => blocks.isTagged(id, '#core:deck'))

  /** Triangles over each cell. */
  const over = new Map<number, number[]>()
  const cell = (x: number, z: number) => x * 4096 + z
  for (const [ci, { cx, cz }] of world.chunks.entries()) {
    const { opaque } = meshLand({
      vol: world.paddedVolume(ci, undefined, LAND_PAD),
      sx: 16,
      sy: world.height,
      sz: 16,
      pad: LAND_PAD,
      table,
      land: round,
      origin: [cx * 16, cz * 16],
      hills: sliceHillField(island.hills!, cx, cz, 16, 16),
      shelves: shelvesNear(island.shelves, cx * 16, cz * 16, cx * 16 + 16, cz * 16 + 16),
    })
    const p = opaque.position
    for (let i = 0; i < opaque.index.length; i += 3) {
      const t: number[] = []
      for (let k = 0; k < 3; k++) {
        const v = opaque.index[i + k]! * 3
        t.push(p[v]! + cx * 16, p[v + 1]!, p[v + 2]! + cz * 16)
      }
      for (let z = Math.floor(Math.min(t[2]!, t[5]!, t[8]!)); z <= Math.max(t[2]!, t[5]!, t[8]!); z++)
        for (let x = Math.floor(Math.min(t[0]!, t[3]!, t[6]!)); x <= Math.max(t[0]!, t[3]!, t[6]!); x++) {
          const list = over.get(cell(x, z))
          if (list) list.push(...t)
          else over.set(cell(x, z), [...t])
        }
    }
  }
  return {
    hills,
    round,
    table,
    /** The highest of the drawn ground at world (x, z). */
    top(x: number, z: number): number {
      let best = -Infinity
      const l = over.get(cell(Math.floor(x), Math.floor(z))) ?? []
      for (let i = 0; i < l.length; i += 9) {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = l.slice(i, i + 9) as [number, number, number, number, number, number, number, number, number]
        const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if (Math.abs(d) < 1e-9) continue
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d
        const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
        best = Math.max(best, u * ay + v * by + (1 - u - v) * cy)
      }
      return best
    },
  }
}
