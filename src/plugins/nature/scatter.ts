/** Where the trees and rocks of a new island stand (pure): by its zones (`planting.ts`), or, where it has none, so many per 1000 cells of its land. */
import { nearDrop, type WorldGenContext } from '@sdk'
import type { Config } from './config'
import type { TreeKind } from './kinds'
import { pickWeighted } from './looks'
import { type Ground, plant, type Planting, type PlannedTree } from './planting'

export interface Planned extends Planting {
  rocks: Array<{ x: number; y: number; z: number }>
}

export function scatter(
  ctx: WorldGenContext,
  cfg: Pick<Config, 'treesPer1000' | 'rocksPer1000' | 'oakShare' | 'foreignShare' | 'planting'>,
  on: {
    kinds: readonly TreeKind[]
    /** Does a tree grow on this block? */
    grows: (block: string) => boolean
    /** …and is this one sand? */
    sand: (block: string) => boolean
    /** Cells kept off a drop. */
    edge: number
    /** The zones of the island (none: it has no such plugin). */
    zones: Ground['zones'] | null
  },
): Planned {
  const { sizeX, sizeZ } = ctx
  const rng = ctx.rng('nature')
  const stand = (x: number, z: number) => {
    const i = ctx.index(x, z)
    return ctx.waterMap[i]! > ctx.heightMap[i]! ? -1 : ctx.heightMap[i]!
  }
  let dry = 0
  for (let i = 0; i < ctx.heightMap.length; i++) if (ctx.waterMap[i]! <= ctx.heightMap[i]!) dry++
  const many = (density: number) => Math.round((dry / 1000) * density)
  const bridge = (ctx.data.terrain as { bridge?: Int16Array } | undefined)?.bridge
  const grass = (i: number, x: number, z: number) =>
    x > 2 &&
    z > 2 &&
    x < sizeX - 3 &&
    z < sizeZ - 3 &&
    on.grows(ctx.surface[i]!) &&
    !bridge?.[i] &&
    ctx.waterMap[i]! <= ctx.heightMap[i]!
  const ok = (i: number, x: number, z: number) => grass(i, x, z) && !nearDrop(stand, x, z, on.edge)
  const taken = new Set<number>()
  const free = (x: number, z: number, r: number) => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (taken.has(ctx.index(x + dx, z + dz))) return false
    return true
  }
  const zoned = on.zones && ctx.heightMap.some((_, i) => on.zones!.zoneAt(i % sizeX, Math.floor(i / sizeX)))
  const planting = zoned
    ? plant(
        {
          sizeX,
          sizeZ,
          zones: on.zones!,
          stand,
          grass: (x, z) => grass(ctx.index(x, z), x, z),
          soil: (x, z) => ok(ctx.index(x, z), x, z),
          sand: (x, z) => stand(x, z) >= 0 && on.sand(ctx.surface[ctx.index(x, z)]!) && !nearDrop(stand, x, z, on.edge),
        },
        cfg.planting,
        on.kinds,
        cfg.foreignShare,
        ctx.rng('planting'),
      )
    : { trees: evenly(), wood: [] }
  for (const t of planting.trees) taken.add(ctx.index(t.x, t.z))
  for (const { x, z, along } of planting.wood) taken.add(ctx.index(x, z)).add(along === 'x' ? ctx.index(x + 1, z) : ctx.index(x, z + 1))
  const rocks: Planned['rocks'] = []
  const stones = many(cfg.rocksPer1000)
  for (let tries = 0; tries < stones * 700 && rocks.length < stones; tries++) {
    const x = Math.floor(rng() * sizeX)
    const z = Math.floor(rng() * sizeZ)
    const i = ctx.index(x, z)
    if (!ok(i, x, z) || !free(x, z, 2)) continue
    const h = ctx.heightMap[i]!
    const nearCliff = [i + 1, i - 1, i + sizeX, i - sizeX].some((j) => ctx.heightMap[j]! >= h + 2)
    // (under the cliffs, and up on the rocky heights)
    if (!nearCliff && rng() < (on.zones?.zoneAt(x, z) === 'heights' ? 0.6 : 0.9)) continue
    taken.add(i)
    rocks.push({ x, y: h, z })
  }
  return { ...planting, rocks }

  /** All over the land alike, but for what a noise leaves thin. */
  function evenly(): PlannedTree[] {
    const grove = ctx.noise('groves')
    const fruitKinds = on.kinds.filter((k) => k.fruitItem && !k.away)
    const local = fruitKinds.filter((k) => !k.exotic)
    const native = local.length ? local[Math.floor(rng() * local.length)]!.id : undefined
    const wild = on.kinds.filter((k) => !k.fruitItem && k.weight > 0)
    const trees: PlannedTree[] = []
    const wanted = many(cfg.treesPer1000)
    for (let tries = 0; tries < wanted * 60 && trees.length < wanted; tries++) {
      const x = Math.floor(rng() * sizeX)
      const z = Math.floor(rng() * sizeZ)
      const i = ctx.index(x, z)
      if (!ok(i, x, z) || !free(x, z, 1)) continue
      if (grove(x * 0.06, z * 0.06) < -0.15 && rng() < 0.85) continue // trees grow in groves
      taken.add(i)
      const r = rng()
      let kind = pickWeighted(wild, rng())?.id ?? native
      if (native && r > cfg.oakShare) kind = rng() < cfg.foreignShare ? fruitKinds[Math.floor(rng() * fruitKinds.length)]!.id : native
      if (kind) trees.push({ x, y: ctx.heightMap[i]!, z, kind })
    }
    return trees
  }
}
