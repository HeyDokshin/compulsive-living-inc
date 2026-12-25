import { Box3, type Object3D } from 'three'
import type { Blockers } from '../world/Blockers'

/** What covers at least this many cells is a building: the camera looks over it, not through it. */
const BUILDING = 6

/** How high the building on a cell reaches when all of it stands (0: none there). Measured once for each look it has. */
export function roofs(blockers: Pick<Blockers, 'at'>): (x: number, z: number) => number {
  const known = new WeakMap<Object3D, { nodes: number; high: number }>()
  const box = new Box3()
  return (x, z) => {
    const e = blockers.at(Math.floor(x), Math.floor(z))
    const view = e?.view
    if (!e || !view || !e.transform || (e.blocker?.w ?? 1) * (e.blocker?.d ?? 1) < BUILDING) return 0
    const nodes = (view.userData.cullNodes as number | undefined) ?? 0
    let k = known.get(view)
    // (its model comes a moment after it stands)
    if (!k || k.nodes !== nodes) {
      box.setFromObject(view)
      // (first asked about while it still grows in: as high as it will stand, not as it is drawn now)
      known.set(view, (k = { nodes, high: box.isEmpty() ? 0 : (box.max.y - view.position.y) / view.scale.y }))
    }
    return e.transform.y + k.high
  }
}
