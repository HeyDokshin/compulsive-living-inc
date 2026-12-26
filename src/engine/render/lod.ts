/**
 * Pure distance-LOD and shadow-culling helpers (zero three.js imports).
 * Keeps crowded villages and wide diorama views fast on Apple Silicon M1 & mobile GPUs
 * without changing close-up visual quality.
 */

/** Tiny rig accessory slots whose silhouette is already covered by the head/body/legs shadow. */
export const TINY_NO_SHADOW_PARTS: ReadonlySet<string> = new Set(['glasses', 'facial', 'neck', 'shoeL', 'shoeR'])

/** Distance (in world blocks from camera focus) beyond which high-poly instanced meshes switch to their coarse LOD. */
export const TREE_LOD_DISTANCE = 18

/** Characters this near (blocks) are always close up: quick graphics draw light copies of things from the very first block. */
const CHARACTER_CLOSE = 12

/** Whether a character is small enough in the picture to move every other frame, with no feet planted. */
export function isFarCharacter(dist: number, lodDistance: number): boolean {
  return dist > Math.max(lodDistance, CHARACTER_CLOSE)
}

/** Minimum triangle count on an instanced mesh before building a coarse distance-LOD proxy. */
export const LOD_MIN_TRIANGLES = 1200

function ramp(d: number, start: number, end: number): number {
  const t = Math.min(1, Math.max(0, (d - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

/** Continuous layer budget. The last shell fades out before its draw is removed. */
export function lodFurShells(maxShells: number, dist: number): number {
  if (maxShells <= 0 || dist >= 18) return 0
  const mid = Math.min(2, maxShells)
  if (dist < 12) return maxShells - (maxShells - mid) * ramp(dist, 8, 12)
  return mid * (1 - ramp(dist, 15, 18))
}

/**
 * How far off (blocks) rich things stay rich as the view draws back: as far as `distance` while a block is `full` points
 * of the screen or more, nowhere once it is `none` — a whole wood is in the picture then, and none of its leaves can be told.
 */
export function lodReach(distance: number, points: number, none: number, full: number): number {
  return distance * Math.min(1, Math.max(0, (points - none) / Math.max(1, full - none)))
}

/** A fresh view picks the nearest LOD. Keep it through small camera reversals. */
export function useLodMesh(dist: number, threshold = TREE_LOD_DISTANCE, wasFar?: boolean): boolean {
  if (threshold <= 0 || wasFar === undefined) return dist > threshold
  const margin = Math.min(0.75, threshold * 0.1)
  return dist > threshold + (wasFar ? -margin : margin)
}
