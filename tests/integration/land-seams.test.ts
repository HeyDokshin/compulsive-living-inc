/** Whole generated islands as they are drawn, with planks and paths laid across their borders: where two materials meet there is one border, never a triangle of a third. */
import { describe, expect, it } from 'vitest'
import { EngineConfigSchema } from '../../src/engine/engineConfig'
import { landParams } from '../../src/engine/render/look'
import { LAND_PAD, meshLand } from '../../src/engine/world/land/landMesher'
import { PAVING_EDGE } from '../../src/engine/world/land/landParams'
import type { MeshBuffers } from '../../src/engine/world/mesher/mesher'
import { VoxelWorld } from '../../src/engine/world/VoxelWorld'
import { generateWorld } from '../../src/engine/world/WorldGen'
import { Config as Terrain, connect, ponds, rivers, shape, surface, voxels } from '../../src/plugins/terrain/gen'

const cfg = Terrain.parse({})
const steps = [shape, rivers, ponds, connect, surface, voxels].map((run, i) => ({ id: `t:${i}`, order: i, run: (c: never) => run(c, cfg) }))
const round = landParams(EngineConfigSchema.parse({}).render.terrain)!
/** What is laid: a plank deck, slabs, gravel (keeps to its cells, but not neatly). */
const LAID: Record<string, number> = { 'core:planks': 1, 'landscaping:path_stone': 1, 'landscaping:path_gravel': 0.6 }

const { pavingShade, pavingShadeWidth } = EngineConfigSchema.parse({}).render.terrain
/** So far from its line (as a share) what is neatly laid darkens the ground beside it by a hundredth at most. */
const FADED = pavingShadeWidth * (1 - Math.sqrt(0.01 / pavingShade)) * PAVING_EDGE
/** The slots of the neatly laid (see `tableOf`), of the island being looked at. */
const NEATLY = new Set<number>()

/** An island of a seed, squares of everything laid wherever sand and grass meet. */
async function island(seed: number): Promise<VoxelWorld> {
  const w = new VoxelWorld()
  await generateWorld(w, steps as never, { seed, chunksX: 8, chunksZ: 8, height: 32, ground: 8 })
  const kinds = Object.keys(LAID)
  const top = (x: number, z: number) => {
    let y = w.height - 1
    while (y > 0 && w.getId(x, y, z) === 'air') y--
    return y
  }
  let put = 0
  for (let z = 6; z < w.sizeZ - 6; z += 5)
    for (let x = 6; x < w.sizeX - 6; x += 5) {
      const y = top(x, z)
      const near = new Set([0, 1, 2, 3].flatMap((i) => [0, 1, 2, 3].map((j) => w.getId(x + i, top(x + i, z + j), z + j))))
      if (!near.has('core:sand') || !near.has('core:grass')) continue
      const block = w.palette.num(kinds[put++ % kinds.length]!)
      for (let i = 0; i < 2; i++)
        for (let j = 0; j < 3; j++) if (top(x + i, z + j) === y && w.getId(x + i, y, z + j) !== 'core:water') w.fillColumn(x + i, z + j, y, y + 1, block)
    }
  expect(put).toBeGreaterThan(20)
  return w
}

/** Every block its own two slots: 2n — its top, 2n + 1 — its side; its colours tell the same. */
function tableOf(w: VoxelWorld) {
  const n = w.palette.size
  for (let b = 0; b < n; b++) if (LAID[w.palette.id(b)] === 1) NEATLY.add(2 * b)
  const per = (f: (b: number) => number) => Array.from({ length: n }, (_, b) => f(b))
  return {
    kind: Uint8Array.from(per((b) => (b ? 1 : 0))),
    tiles: new Float32Array(n * 24),
    liquid: Uint8Array.from(per((b) => (w.palette.id(b) === 'core:water' ? 1 : 0))),
    laid: Float32Array.from(per((b) => LAID[w.palette.id(b)] ?? 0)),
    topColor: Float32Array.from(per((b) => b).flatMap((b) => [1, 2 * b, 0])),
    sideColor: Float32Array.from(per((b) => b).flatMap((b) => [1, 2 * b + 1, 0])),
    detailTop: Int16Array.from(per((b) => 2 * b)),
    detailSide: Int16Array.from(per((b) => 2 * b + 1)),
  }
}

function drawn(w: VoxelWorld): Array<{ m: MeshBuffers; x: number; z: number }> {
  const table = tableOf(w)
  return w.chunks.map(({ cx, cz }, i) => ({
    x: cx * 16,
    z: cz * 16,
    m: meshLand({
      vol: w.paddedVolume(i, undefined, LAND_PAD),
      sx: 16,
      sy: w.height,
      sz: 16,
      pad: LAND_PAD,
      table,
      land: round,
      origin: [cx * 16, cz * 16],
    }).opaque,
  }))
}

describe.each([7, 14])('the ground of the island of seed %i', async (seed) => {
  const chunks = drawn(await island(seed))

  it('draws one pair of materials in every triangle, tops and banks, each in its own colour', () => {
    let mixed = 0
    let hazy = 0
    let all = 0
    for (const { m } of chunks)
      for (let i = 0; i < m.index.length; i += 3) {
        all++
        const v = [m.index[i]!, m.index[i + 1]!, m.index[i + 2]!]
        if (v.some((k) => m.detail![k] !== m.detail![v[0]!] || m.mat2![k * 2] !== m.mat2![v[0]! * 2])) mixed++
        // (the colour's second part over its first is the slot it is of: a colour between two materials is neither's)
        if (v.some((k) => Math.abs(m.color[k * 3 + 1]! / m.color[k * 3]! - Math.floor(m.detail![k]! + 0.5)) > 1e-3)) hazy++
      }
    expect(all).toBeGreaterThan(200_000)
    expect({ mixed, hazy }).toEqual({ mixed: 0, hazy: 0 })
  })

  it('goes on across every edge between two triangles: the same material at the same share, or one material alone on both sides', () => {
    /** Per edge of the flat ground (its two ends): what the first triangle draws there. */
    const there = new Map<string, string>()
    const cuts: string[] = []
    let faint = 0
    let edges = 0
    for (const { m, x, z } of chunks) {
      const at = (v: number) => [m.position[v * 3]! + x, m.position[v * 3 + 1]!, m.position[v * 3 + 2]! + z].map((c) => c.toFixed(4)).join()
      const shows = (v: number) => {
        const t = m.mat2![v * 2 + 1]!
        const [a, b] = [m.detail![v]!, m.mat2![v * 2]!]
        if (a === b) return `${a}`
        // beside what is neatly laid: how far its line is, whatever lies beyond it, and nothing where its shade has faded
        const neat = NEATLY.has(a) ? a : b
        if (NEATLY.has(a) !== NEATLY.has(b)) {
          const own = neat === b ? t : 1 - t
          const shown = own >= 0.5 ? neat : neat === a ? b : a
          return Math.abs(own - 0.5) > FADED ? `${shown}` : `${shown} by ${neat}@${own.toFixed(2)}`
        }
        // (a share this small never comes through: the noise and the relief of the border reach less far)
        return t < 0.1 ? `${a}` : t > 0.9 ? `${b}` : `${a}|${b}@${t.toFixed(2)}`
      }
      for (let i = 0; i < m.index.length; i += 3)
        for (let s = 0; s < 3; s++) {
          const [p, q] = [m.index[i + s]!, m.index[i + ((s + 1) % 3)]!]
          if (m.bank![p] || m.bank![q]) continue
          const [a, b] = [at(p), at(q)]
          const [key, says] = a < b ? [`${a} ${b}`, `${shows(p)} ${shows(q)}`] : [`${b} ${a}`, `${shows(q)} ${shows(p)}`]
          const other = there.get(key)
          if (other === undefined) there.set(key, says)
          else {
            edges++
            // (three materials meet at a point, and the borders of each two of them end there: half and half)
            if (other === says || (/@0\.50/.test(other) && /@0\.50/.test(says))) continue
            const plain = (t: string) => t.replace(/ by \S+/g, '')
            if (plain(other) === plain(says)) faint++
            else cuts.push(`${key}: ${other} / ${says}`)
          }
        }
    }
    expect(edges).toBeGreaterThan(200_000)
    expect(cuts).toEqual([])
    // (only the faint shade of a line may end where two loose materials meet right beside it)
    expect(faint).toBeLessThan(5)
  })
})
