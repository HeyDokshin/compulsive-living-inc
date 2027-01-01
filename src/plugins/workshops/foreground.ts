/**
 * What stands before the two in the close-up of a talk (pure: tested without three.js). The camera cuts away what is
 * nearer than its `clip`, and through a bench that is a slab in the air with scraps of a pot over it. So a bench the cut
 * would go through is left whole (it hides no more than their feet), and the things on such ones are out of the picture.
 */

/** The shot of `cutscene:talk`: what it looks at, from where (degrees), and how far before that it begins (blocks). */
export interface Cut {
  readonly x: number
  readonly y: number
  readonly z: number
  readonly yaw: number
  readonly pitch: number
  clip: number
}
/** A cell of a bench (its middle), and what stands on it. */
export interface Bench {
  readonly x: number
  readonly z: number
  /** About so high is what is shown on it (blocks). */
  readonly high?: number
  readonly thing: { visible: boolean }
}

/** How high (blocks over the floor) what stands at the point (x, z) reaches: a bench with what is on it; not told of anything else. */
export function topsOf(benches: readonly Bench[], x: number, z: number): number | undefined {
  for (const b of benches) {
    const dx = Math.abs(b.x - x)
    const dz = Math.abs(b.z - z)
    if (dx <= 0.5 && dz <= 0.5) return HIGH + (dx < WIDE && dz < WIDE ? (b.high ?? 0) : 0)
  }
}

/** A bench is a block high, and nothing on one is taller than this (blocks). */
const HIGH = 1
const THING = 1.5
/** It goes so far from the middle of its cell. */
const WIDE = 0.3
/** Its top slab is drawn this far past its cell (`rooms/walls.ts`), and the cut keeps this far from what is drawn. */
const OVERHANG = 0.01
const SLACK = 0.02
const RAD = Math.PI / 180

/** The shot begins behind nothing it would cut through. `floor`: how high the benches stand. */
export function clearForeground(shot: Cut, benches: readonly Bench[], floor: number): void {
  const up = Math.sin(shot.pitch * RAD)
  const ux = Math.sin(shot.yaw * RAD) * Math.cos(shot.pitch * RAD)
  const uz = Math.cos(shot.yaw * RAD) * Math.cos(shot.pitch * RAD)
  const half = (Math.abs(ux) + Math.abs(uz)) * (0.5 + OVERHANG) + SLACK
  const low = (floor - shot.y) * up
  for (const b of benches) b.thing.visible = (b.x - shot.x) * ux + (b.z - shot.z) * uz + half + low + (HIGH + THING) * up < shot.clip
  // (one left whole may bring the cut into the next)
  for (let i = 0; i < benches.length; i++) {
    const was = shot.clip
    for (const b of benches) {
      const at = (b.x - shot.x) * ux + (b.z - shot.z) * uz
      if (at - half + low < shot.clip) shot.clip = Math.max(shot.clip, at + half + low + HIGH * up)
    }
    if (shot.clip === was) return
  }
}

/** The talk is over, and the camera is back. */
export function showAll(benches: readonly Bench[]): void {
  for (const b of benches) b.thing.visible = true
}
