/** Which flowers of an older island nobody planted (pure, tested in tests/plugins/garden/wild.test.ts). */

export interface Grown {
  x: number
  z: number
  species: string
  wild: boolean
  /** The day it was last watered by hand; −1: never. */
  watered: number
}

/**
 * What the rain bred of wild flowers was once kept as planted. It stands beside its like, back to a wild one, and was
 * never watered by hand: those are given back.
 */
export function bredWild<T extends Grown>(flowers: readonly T[]): T[] {
  const at = new Map(flowers.map((f) => [`${f.x},${f.z}`, f]))
  const out: T[] = []
  const known = new Set(flowers.filter((f) => f.wild))
  for (const f of known)
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const near = at.get(`${f.x + dx},${f.z + dz}`)
        if (!near || known.has(near) || near.species !== f.species || near.watered >= 0) continue
        known.add(near)
        out.push(near)
      }
  return out
}
