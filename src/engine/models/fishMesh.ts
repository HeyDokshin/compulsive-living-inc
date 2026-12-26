/** A fish (see fish.ts) as three.js draws it: one geometry, seen near or — with fewer points — in a crowd of them. */
import type { BufferGeometry } from 'three'
import type { ModelDef } from './defs'
import { buildFish, type FishDef } from './fish'
import { setGlow, toGeometry } from './modelGeometry'
import type { VoxelModel } from './voxelModel'

/** How close the points of a light copy lie. */
const LIGHT = 0.45

/** What stands for its voxels: how big it is, and its colours. */
export const fishModel = (def: FishDef, palette: Record<string, string>): VoxelModel => ({
  size: [...def.size],
  voxels: new Uint8Array(0),
  colors: ['#000000', ...Object.values(palette)],
})

/** Standing on its middle, whatever the pivot. */
export function fishGeometry(fish: FishDef, def: ModelDef, colors: string[], light: boolean): BufferGeometry {
  const data = buildFish(fish, Object.keys(def.palette), light ? LIGHT : 1)
  const geo = toGeometry(data, colors)
  const color = geo.getAttribute('color')
  data.tone.forEach((k, i) => color.setXYZ(i, color.getX(i) * k, color.getY(i) * k, color.getZ(i) * k))
  setGlow(geo, data.colorIndex, def)
  return geo
}

/** Made for so long at a time (ms). */
const SLICE = 5

/** Do this for each, a few at a time: a whole crowd of fish built at once would stop a frame. */
export async function aFewAtATime<T>(all: readonly T[], make: (one: T) => void): Promise<void> {
  let from = performance.now()
  for (const one of all) {
    make(one)
    if (performance.now() - from < SLICE) continue
    await new Promise((next) => setTimeout(next))
    from = performance.now()
  }
}
