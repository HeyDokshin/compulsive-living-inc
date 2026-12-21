/**
 * Where a thing sits in the fist (pure). Grips are written in sixteenths of a block — a voxel of a
 * model drawn 16 to a block — so a model drawn finer is held in the same place at the same size.
 */
const SIXTEENTH = 1 / 16

export interface HeldPlace {
  /** The model's own scale in the holder: 1 for a model drawn 16 voxels to a block. */
  size: number
  x: number
  y: number
  z: number
  /** How far its top is from the fist, along the thing. */
  reach: number
}

export function heldPlace(
  grip: readonly [number, number, number] | undefined,
  info: { size: readonly [number, number, number]; pivot: readonly [number, number, number]; scale: number },
  scale: number,
): HeldPlace {
  const size = info.scale / SIXTEENTH
  const [px, py, pz] = info.pivot
  // (in sixteenths: the model's voxels times `size`)
  const top = info.size[1] * size
  if (!grip) return { size, x: 0, y: 0, z: 0, reach: (top - py * size) * scale }
  return {
    size,
    x: -(grip[0] - px * size) * scale,
    y: -(grip[1] - py * size) * scale,
    z: -(grip[2] - pz * size) * scale,
    reach: (top - grip[1]) * scale,
  }
}
