/** Soft swells of the open ground (pure): drawn by the land's mesher, stood on by everything on it. */
import { valueNoise } from '../mesher/mesher'

const SEED = 41

/** How far the ground is drawn above its blocks at world (x, z): 0 … `height`. */
export function swellAt(x: number, z: number, height: number, scale: number): number {
  if (height <= 0) return 0
  return height * valueNoise(x * scale, z * scale, SEED)
}
