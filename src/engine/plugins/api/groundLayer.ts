/** What a plugin lays on the island's ground: maps of it, a byte per column. */
export interface GroundMask {
  sizeX: number
  sizeZ: number
  data: Uint8Array
}
/**
 * A layer of the island's ground (`api.render.ground.layer`): a map, a byte per column of the island (x + z · sizeX,
 * 0 = none of it … 255 = all), and what the ground does where it lies. Everything but the map is optional.
 */
export interface GroundLayer {
  map: GroundMask
  /** Drawn as this block's top (`block`: an id) where it lies on these blocks (`on`: an id or a #tag), in this colour instead of the block's own. One layer at a time can be. */
  paint?: { block: string; on: string; color?: string }
  /** The snow on it: lies this much thinner (`thin`, 0…1), or is cleared off (`clear`). */
  snow?: { thin?: number; clear?: boolean }
  /** Rain does not reach it: the ground under it gets wet later and dries sooner. */
  dry?: boolean
  /** Plants do not root on it (grass and flowers leave it). */
  bare?: boolean
  /** Fallen leaves gather on it (in the seasons they lie): the more of the layer, the thicker. */
  litter?: boolean
  /** It changes a little at a time (steps on a trail): `layerChanged` does not raise `snowVersion`. */
  gradual?: boolean
}
