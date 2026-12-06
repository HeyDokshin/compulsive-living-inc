/**
 * Pure distance-LOD and shadow-culling helpers (zero three.js imports).
 * Keeps crowded villages and wide diorama views fast on Apple Silicon M1 & mobile GPUs
 * without changing close-up visual quality.
 */

/** Tiny rig accessory slots whose silhouette is already covered by the head/body/legs shadow. */
export const TINY_NO_SHADOW_PARTS: ReadonlySet<string> = new Set(['glasses', 'facial', 'neck', 'shoeL', 'shoeR'])

/** Distance (in world blocks from camera focus) beyond which high-poly instanced meshes switch to their coarse LOD. */
export const TREE_LOD_DISTANCE = 18

/** Minimum triangle count on an instanced mesh before building a coarse distance-LOD proxy. */
export const LOD_MIN_TRIANGLES = 1200

/**
 * How many fur shells to render for a character rig at horizontal distance `dist` from camera focus.
 * - Close (< 10 blocks): full shell count (all plush detail)
 * - Medium (10..18 blocks): at most 2 shells (~60% less overdraw, visually seamless)
 * - Far (>= 18 blocks): 0 shells (base velvet-rim mesh still has Charlie peach-fuzz silhouette)
 */
export function lodFurShells(maxShells: number, dist: number): number {
  if (maxShells <= 0) return 0
  if (dist < 10) return maxShells
  if (dist < 18) return Math.min(maxShells, 2)
  return 0
}

/** Whether an instanced entity at `dist` blocks from camera focus should use its coarse LOD geometry. */
export function useLodMesh(dist: number, threshold = TREE_LOD_DISTANCE): boolean {
  return dist > threshold
}
