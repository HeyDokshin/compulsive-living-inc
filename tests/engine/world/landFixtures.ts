/** What the tests of the land share: three blocks, their table, the land's settings, the hills', and a chunk of a world. */
import { LAND_PAD, type LandInput } from '../../../src/engine/world/land/landParams'

export const GRASS = 1
export const WATER = 2
export const SAND = 3

export const table = {
  kind: new Uint8Array([0, 1, 2, 1]),
  tiles: new Float32Array(72),
  liquid: new Uint8Array([0, 0, 1, 0]),
  topColor: new Float32Array([0, 0, 0, 0.4, 0.8, 0.3, 0.5, 0.8, 0.9, 0.9, 0.85, 0.6]),
  sideColor: new Float32Array([0, 0, 0, 0.7, 0.5, 0.3, 0.5, 0.8, 0.9, 0.9, 0.85, 0.6]),
  detailTop: new Int16Array([-1, 0, -1, 2]),
  detailSide: new Int16Array([-1, 1, -1, 2]),
}

export const land0 = { subdiv: 3, lip: 0.16, lipWidth: 0.4, lean: 0.09, foot: 0.16, turf: 0.6, turfMax: 1.3, shoreDrop: 0.3, shoreLean: 0.75, ao: 0.4 }

/** The small hills the tests grow: two thirds of a block at most. */
export const HILL_PARAMS = { height: 0.67, scale: 0.045, coverage: 0.55, seed: 42 }

/** Chunk `cx` (16 × `height` × 16) of a world given by a block function over world coordinates. */
export function landChunk(height: number, cx: number, block: (x: number, y: number, z: number) => number, land: LandInput['land'] = land0): LandInput {
  const PX = 16 + LAND_PAD * 2
  const vol = new Uint16Array(PX * PX * (height + 2))
  for (let y = 0; y < height; y++)
    for (let z = -LAND_PAD; z < 16 + LAND_PAD; z++)
      for (let x = -LAND_PAD; x < 16 + LAND_PAD; x++) vol[x + LAND_PAD + (z + LAND_PAD) * PX + (y + 1) * PX * PX] = block(cx * 16 + x, y, z)
  return { vol, sx: 16, sy: height, sz: 16, pad: LAND_PAD, table, land, origin: [cx * 16, 0] }
}
