/** The woven edge of a hall's carpets (pure, tested in tests/plugins/museum/museum.test.ts): a stripe a little way in, round every corner. */
import type { HallPlan } from './layout'

export interface Strip {
  x0: number
  z0: number
  x1: number
  z1: number
}

/** `carpets`: the characters whose floor is one; the stripe is `wide` and begins `inset` from the edge (blocks). A case standing on it, a doorway: it goes on under them. */
export function edging(plan: HallPlan, carpets: ReadonlySet<string>, inset: number, wide: number): Strip[] {
  const out: Strip[] = []
  const way = new Set([...plan.doors, ...plan.ways.flatMap((w) => w.cells)].map((c) => `${c.x},${c.z}`))
  const far = inset + wide
  for (let z = 0; z < plan.depth; z++)
    for (let x = 0; x < plan.width; x++) {
      const ch = plan.floorOf(x, z)
      if (!carpets.has(ch) || plan.caseAt(x, z)) continue
      const goesOn = (dx: number, dz: number) => plan.floorOf(x + dx, z + dz) === ch || !!plan.caseAt(x + dx, z + dz) || way.has(`${x + dx},${z + dz}`)
      // (to where the stripe round the corner is: inside this cell, or past it where the carpet turns outwards)
      const end = (dx: number, dz: number, ox: number, oz: number) => (goesOn(dx, dz) ? (goesOn(dx + ox, dz + oz) ? -far : 0) : inset)
      for (const s of [-1, 1]) {
        if (!goesOn(0, s)) {
          const [a, b] = s < 0 ? [z + inset, z + far] : [z + 1 - far, z + 1 - inset]
          out.push({ x0: x + end(-1, 0, 0, s), x1: x + 1 - end(1, 0, 0, s), z0: a, z1: b })
        }
        if (!goesOn(s, 0)) {
          const [a, b] = s < 0 ? [x + inset, x + far] : [x + 1 - far, x + 1 - inset]
          out.push({ z0: z + end(0, -1, s, 0), z1: z + 1 - end(0, 1, s, 0), x0: a, x1: b })
        }
      }
    }
  return out
}
