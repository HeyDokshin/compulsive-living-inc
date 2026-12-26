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

type Point = Readonly<{ x: number; y: number; z: number }>

/**
 * How a piece of furniture stands on the palm: on its lowest point and by its middle, whatever point it is set out by
 * (a clock's is on the wall behind it), and so small that it is `most` long, wide and high at most (`size` 1: it is no bigger).
 * `box`: what is drawn of it, `blocks`: how many blocks one of its units is.
 */
export function onPalm(box: { min: Point; max: Point }, blocks: number, most: number): { size: number; x: number; y: number; z: number } {
  const { min, max } = box
  const longest = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) * blocks
  return { size: Math.min(1, most / longest), x: -(min.x + max.x) / 2, y: -min.y, z: -(min.z + max.z) / 2 }
}

/** The tip in the holder's axes, before the holder rotates around the grip. */
export function heldTip(
  place: HeldPlace,
  scale: number,
  pivot: readonly [number, number, number],
  tip?: readonly [number, number, number],
): [number, number, number] {
  if (!tip) return [0, place.reach, 0]
  return [
    place.x + (tip[0] - pivot[0] * place.size) * scale,
    place.y + (tip[1] - pivot[1] * place.size) * scale,
    place.z + (tip[2] - pivot[2] * place.size) * scale,
  ]
}

/** Relative wrist pitch in radians/s becomes an angular lag. Cap changes from dropped frames. */
export function wristLag(pitchSpeed: number, seconds: number, previous: number, dt: number): number {
  const target = Math.max(-0.26, Math.min(0.26, -pitchSpeed * seconds))
  return previous + (target - previous) * -Math.expm1(-dt / 0.05)
}

/** A quick kick followed by a small, damped return. Age starts at the authored action hit. */
export function toolRecoil(age: number, strength: number): number {
  if (age <= 0 || age >= 0.45) return 0
  return strength * -Math.expm1(-age / 0.011) * Math.exp(-age / 0.087) * Math.cos(age * 30)
}

/** The tilt of a thing held up for everyone to see. One carried head up by the far end of its handle (a shovel) is shown so, too. */
export const shownTilt = (up: number, carried: number): number => (Math.abs(carried) > Math.PI / 2 ? up + Math.PI : up)
