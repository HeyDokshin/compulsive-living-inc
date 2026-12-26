/** Where the trees and rocks of a new island stand (pure): so many per 1000 cells of its land. */
import { nearDrop, type WorldGenContext } from '@sdk'
import type { Config } from './config'
import type { TreeKind } from './index'
import { pickWeighted } from './looks'

export interface Planned {
  trees: Array<{ x: number; y: number; z: number; kind: string }>
  rocks: Array<{ x: number; y: number; z: number }>
}

export function scatter(
  ctx: WorldGenContext,
  cfg: Pick<Config, 'treesPer1000' | 'rocksPer1000' | 'oakShare' | 'foreignShare'>,
  on: {
    kinds: readonly TreeKind[]
    /** Does a tree grow on this block? */
    grows: (block: string) => boolean
    /** Cells kept off a drop. */
    edge: number
  },
): Planned {
  const { sizeX, sizeZ } = ctx
  const rng = ctx.rng('nature')
  const grove = ctx.noise('groves')
  const fruitKinds = on.kinds.filter((k) => k.fruitItem && !k.away)
  const local = fruitKinds.filter((k) => !k.exotic)
  const native = local.length ? local[Math.floor(rng() * local.length)]!.id : undefined
  const wild = on.kinds.filter((k) => !k.fruitItem && k.weight > 0)
  const stand = (x: number, z: number) => {
    const i = ctx.index(x, z)
    return ctx.waterMap[i]! > ctx.heightMap[i]! ? -1 : ctx.heightMap[i]!
  }
  let dry = 0
  for (let i = 0; i < ctx.heightMap.length; i++) if (ctx.waterMap[i]! <= ctx.heightMap[i]!) dry++
  const many = (density: number) => Math.round((dry / 1000) * density)
  const bridge = (ctx.data.terrain as { bridge?: Int16Array } | undefined)?.bridge
  const ok = (i: number, x: number, z: number) =>
    x > 2 &&
    z > 2 &&
    x < sizeX - 3 &&
    z < sizeZ - 3 &&
    on.grows(ctx.surface[i]!) &&
    !bridge?.[i] &&
    ctx.waterMap[i]! <= ctx.heightMap[i]! &&
    !nearDrop(stand, x, z, on.edge)
  const taken = new Set<number>()
  const free = (x: number, z: number, r: number) => {
    for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) if (taken.has(ctx.index(x + dx, z + dz))) return false
    return true
  }
  const trees: Planned['trees'] = []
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
  const rocks: Planned['rocks'] = []
  const stones = many(cfg.rocksPer1000)
  for (let tries = 0; tries < stones * 700 && rocks.length < stones; tries++) {
    const x = Math.floor(rng() * sizeX)
    const z = Math.floor(rng() * sizeZ)
    const i = ctx.index(x, z)
    if (!ok(i, x, z) || !free(x, z, 2)) continue
    const h = ctx.heightMap[i]!
    const nearCliff = [i + 1, i - 1, i + sizeX, i - sizeX].some((j) => ctx.heightMap[j]! >= h + 2)
    if (!nearCliff && rng() < 0.9) continue
    taken.add(i)
    rocks.push({ x, y: h, z })
  }
  return { trees, rocks }
}
