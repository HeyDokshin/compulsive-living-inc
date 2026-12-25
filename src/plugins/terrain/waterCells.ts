import type { PluginApi } from '@sdk'

/** Blocks that are laid over water to walk on. */
const isDeck = (id: string) => id === 'core:planks' || id === 'piers:deck'

type Columns = Pick<PluginApi['world'], 'sizeX' | 'sizeZ' | 'height' | 'AIR' | 'surfaceY' | 'getBlock'>

/** Exposed liquid and liquid beneath a walkable plank deck. This scan is only
 * used by the visual current; gameplay still asks whether a cell is exposed. A row of columns a step. */
export function* visualWaterLevels(w: Columns, liquid: (id: string) => boolean) {
  const sx = w.sizeX,
    sz = w.sizeZ
  const ground = new Uint8Array(sx * sz),
    height = new Uint8Array(sx * sz)
  for (let z = 0; z < sz; z++) {
    yield
    for (let x = 0; x < sx; x++) {
      const i = x + z * sx,
        y = w.surfaceY(x, z)
      ground[i] = y
      let top = y
      const isLiquid = (h: number) => h >= 0 && h < w.height && liquid(w.getBlock(x, h, z))
      if (!isLiquid(top)) {
        if (!isDeck(w.getBlock(x, y - 1, z))) continue
        // Allow a small air gap under the deck, never arbitrary solid ground.
        top = y - 2
        while (top > Math.max(0, y - 4) && w.getBlock(x, top, z) === w.AIR) top--
        if (!isLiquid(top)) continue
      }
      while (isLiquid(top + 1)) top++
      height[i] = top + 1
    }
  }
  return { ground, height }
}

/** The water of every column: how many blocks of it, whatever lies over it; the ground under it or the deck on it. */
export function waterDepths(w: Columns, liquid: (id: string) => boolean) {
  const { sizeX, sizeZ } = w
  const depth = new Uint8Array(sizeX * sizeZ),
    stand = new Uint8Array(sizeX * sizeZ),
    deck = new Uint8Array(sizeX * sizeZ)
  for (let z = 0; z < sizeZ; z++)
    for (let x = 0; x < sizeX; x++) {
      const i = x + z * sizeX
      for (let y = 0; y < w.height; y++) if (liquid(w.getBlock(x, y, z))) depth[i]!++
      stand[i] = w.surfaceY(x, z)
      if (isDeck(w.getBlock(x, stand[i]! - 1, z))) deck[i] = 1
    }
  return { depth, stand, deck }
}
