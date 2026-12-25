import type { FootGround } from '../models/footPlacement'
import type { WalkService } from '../world/WalkService'

/** The top of a drawn board, in world coordinates. */
export interface Tread {
  x0: number
  x1: number
  z0: number
  z1: number
  y: number
}

/** Room stairs are finer than their collision blocks. Sample the very boards that are drawn. */
/** The walked floor as feet meet it: the blocks' tops with the drawn ground's lift (swells, hills, bent edges, snow) over them. */
export const liftedFloor =
  (walking: Pick<WalkService, 'footFloor'>, lift: (x: number, z: number, y?: number) => number): FootGround =>
  (x, z, base, reach) => {
    const floor = walking.footFloor(x, z, base - lift(x, z), reach)
    return floor === undefined ? undefined : floor + lift(x, z, floor)
  }

export class FootSurfaces {
  private readonly flights = new Set<readonly Tread[]>()
  floor: FootGround = () => undefined

  add(treads: readonly Tread[]): () => void {
    this.flights.add(treads)
    return () => void this.flights.delete(treads)
  }

  readonly height: FootGround = (x, z, base, reach) => {
    let top = -Infinity
    let onStairs = false
    for (const flight of this.flights)
      for (const t of flight) {
        if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1) continue
        onStairs = true
        if (Math.abs(t.y - base) <= reach) top = Math.max(top, t.y)
      }
    return onStairs ? (top === -Infinity ? undefined : top) : this.floor(x, z, base, reach)
  }
}
