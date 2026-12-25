/** Boxes put on a room's walls: along the wall, up from the floor, and across it from its inner face. */
import type { MeshBuilder } from './geometry'
import type { WallRun } from './shell'

/** Does the wall run along x? */
export const alongX = (run: WallRun): boolean => run.side === 'north' || run.side === 'south'

/** Positions across a wall: from its inner face `d` units out (negative: into the room). */
export function across(run: WallRun, d0: number, d1: number): [number, number] {
  const a = run.plane + (run.out[0] + run.out[1]) * d0
  const b = run.plane + (run.out[0] + run.out[1]) * d1
  return a < b ? [a, b] : [b, a]
}

/** …for a room whose floor is at `Y`. */
export const boxesOn =
  (Y: number) =>
  (b: MeshBuilder, run: WallRun, a: number, bb: number, y0: number, y1: number, d0: number, d1: number, skip: Parameters<MeshBuilder['box']>[2] = []): void => {
    const [p0, p1] = across(run, d0, d1)
    if (alongX(run)) b.box([a, Y + y0, p0], [bb, Y + y1, p1], skip)
    else b.box([p0, Y + y0, a], [p1, Y + y1, bb], skip)
  }
