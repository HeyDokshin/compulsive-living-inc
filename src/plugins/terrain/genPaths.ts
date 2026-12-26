/**
 * Step 250: every part of the ground level big enough to live on can be walked to over bridges, straight across a river
 * or a strait, and none by too long a way round. Raised land is for ladders.
 */
import type { WorldGenContext } from '@sdk'
import { type Config, type Landmark, td } from './genConfig'
import { NEIGHBOURS } from './genGrid'

/** Height a walker stands at in a column, or -1 if it can't stand there (water, sea). */
function standHeight(ctx: WorldGenContext, i: number): number {
  return ctx.waterMap[i]! > ctx.heightMap[i]! ? -1 : ctx.heightMap[i]!
}

/** 4-connected regions where neighbours differ by at most `step` in height. */
function walkRegions(sizeX: number, sizeZ: number, height: Int16Array, step: number) {
  const label = new Int32Array(sizeX * sizeZ).fill(-1)
  const queue = new Int32Array(sizeX * sizeZ)
  const sizes: number[] = []
  for (let start = 0; start < label.length; start++) {
    if (label[start] !== -1 || height[start]! < 0) continue
    const id = sizes.length
    label[start] = id
    queue[0] = start
    let tail = 1
    for (let head = 0; head < tail; head++) {
      const i = queue[head]!
      const x = i % sizeX
      const z = Math.floor(i / sizeX)
      for (const [dx, dz] of NEIGHBOURS) {
        const j = i + dx + dz * sizeX
        if (x + dx < 0 || z + dz < 0 || x + dx >= sizeX || z + dz >= sizeZ || label[j] !== -1) continue
        if (height[j]! < 0 || Math.abs(height[j]! - height[i]!) > step) continue
        label[j] = id
        queue[tail++] = j
      }
    }
    sizes.push(tail)
  }
  return { label, sizes }
}

/** Steps on foot from a cell to every other (−1: not to be walked to). */
function onFoot(sizeX: number, height: Int16Array, step: number, from: number): Int32Array {
  const far = new Int32Array(height.length).fill(-1)
  const queue = new Int32Array(height.length)
  far[from] = 0
  queue[0] = from
  let tail = 1
  for (let head = 0; head < tail; head++) {
    const i = queue[head]!
    for (const j of [i + 1, i - 1, i + sizeX, i - sizeX]) {
      if (!(height[j]! >= 0) || far[j] !== -1 || Math.abs(height[j]! - height[i]!) > step) continue
      far[j] = far[i]! + 1
      queue[tail++] = j
    }
  }
  return far
}

export interface Ways {
  /** Height of the deck laid over a column (0: none). */
  bridge: Int16Array
  built: number
  /** Parts of the lowest land worth living on that are still apart. */
  regions: number
}

/**
 * Bridges over the ground of these heights (−1: water; it becomes the height of a deck where one is laid): `wet` — may a
 * deck of this height lie over the column; `near` — where the village is. The islet of a lake is worth a bridge however
 * small it is: one sees its tree and wants to come up to it.
 */
export function layBridges(
  { sizeX, sizeZ, height, ground }: { sizeX: number; sizeZ: number; height: Int16Array; ground: number },
  wetUnder: (i: number, deck: number) => boolean,
  { green: near, landmarks }: { green: { x: number; z: number }; landmarks: readonly Landmark[] },
  { step, maxBridge, maxConnectors, minRegion, detour }: Config['paths'],
): Ways {
  const bridge = new Int16Array(height.length)
  let built = 0
  const wet = (i: number, deck: number) => !bridge[i] && height[i] === -1 && wetUnder(i, deck)

  /** The best straight way over water from a cell of `good` to one that `leads` somewhere from there. */
  const span = (good: (i: number) => boolean, leads: (a: number, b: number) => boolean) => {
    let best = Infinity
    let at: { a: number; d: number; len: number } | null = null
    for (let z = 1; z < sizeZ - 1; z++)
      for (let x = 1; x < sizeX - 1; x++) {
        const a = x + z * sizeX
        const deck = height[a]!
        if (deck < 0 || bridge[a] || !good(a)) continue
        for (const [dx, dz] of NEIGHBOURS) {
          const d = dx + dz * sizeX
          if (!wet(a + d, deck)) continue
          let len = 2
          while (len <= maxBridge && x + dx * len > 0 && x + dx * len < sizeX - 1 && z + dz * len > 0 && z + dz * len < sizeZ - 1 && wet(a + d * len, deck))
            len++
          const b = a + d * len
          if (len > maxBridge || height[b] !== deck || bridge[b] || !leads(a, b)) continue
          // short, near the village, and two planks wide
          const cost = len * 3 + Math.hypot(x - near.x, z - near.z) * 0.2 + (twin(a, d, len, deck) ? 0 : 6)
          if (cost < best) ((best = cost), (at = { a, d, len }))
        }
      }
    return at
  }
  /** The row beside a span that can be laid as well (0: neither). */
  const twin = (a: number, d: number, len: number, deck: number): number => {
    for (const o of Math.abs(d) === 1 ? [sizeX, -sizeX] : [1, -1]) {
      let ok = height[a + o] === deck && height[a + o + d * len] === deck
      for (let m = 1; m < len && ok; m++) ok = wet(a + o + d * m, deck)
      if (ok) return o
    }
    return 0
  }
  const lay = ({ a, d, len }: { a: number; d: number; len: number }) => {
    const deck = height[a]!
    const o = twin(a, d, len, deck)
    for (let m = 1; m < len; m++) for (const j of o ? [a + d * m, a + o + d * m] : [a + d * m]) height[j] = bridge[j] = deck
    built++
  }

  // (the middle of a lake is on its islet or just off it)
  const middles = landmarks.flatMap((l) =>
    l.kind === 'lake' ? Array.from({ length: 25 }, (_, n) => l.x + (n % 5) - 2 + (l.z + Math.floor(n / 5) - 2) * sizeX) : [],
  )
  let parts = walkRegions(sizeX, sizeZ, height, step)
  const worth = (id: number) => parts.sizes[id]! >= minRegion || middles.some((i) => parts.label[i] === id)
  for (let n = 0; n < maxConnectors; n++) {
    const { label, sizes } = parts
    const main = sizes.indexOf(Math.max(...sizes))
    const at = span(
      (i) => label[i] === main,
      (_, b) => label[b] !== main && worth(label[b]!),
    )
    if (!at) break
    lay(at)
    parts = walkRegions(sizeX, sizeZ, height, step)
  }
  // a long way round to the other bank: a bridge there too
  for (let n = 0; n < maxConnectors; n++) {
    const far = onFoot(sizeX, height, step, near.x + near.z * sizeX)
    const at = span(
      (i) => far[i]! >= 0,
      (a, b) => far[b]! - far[a]! > detour,
    )
    if (!at) break
    lay(at)
  }
  // (raised land that stays apart is not counted)
  const regions = parts.sizes.filter((_, id) => worth(id) && height[parts.label.indexOf(id)] === ground).length
  return { bridge, built, regions }
}

export function connect(ctx: WorldGenContext, cfg: Config): void {
  const t = td(ctx)
  const { sizeX, sizeZ, ground } = ctx
  const height = Int16Array.from(t.land, (_, i) => standHeight(ctx, i))
  // (a deck takes the place of the top block of the water)
  const ways = layBridges({ sizeX, sizeZ, height, ground }, (i, deck) => ctx.waterMap[i]! <= deck && ctx.heightMap[i]! < deck, t.plan, cfg.paths)
  t.bridge = ways.bridge
  t.bridgesBuilt = ways.built
  t.regions = ways.regions
}
