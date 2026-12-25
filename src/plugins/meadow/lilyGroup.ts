/** Small lilies made into groups: leaves float round a single flower or leaf, in the water it keeps clear anyway. */
import type { PluginApi } from '@sdk'

type THREE = PluginApi['render']['three']
type Geometry = NonNullable<ConstructorParameters<THREE['Mesh']>[0]>

/** Turns of the golden angle: no two leaves lie in a line with the middle. */
const TURN = 2.39996
/** Each next leaf is so much smaller than the one before. */
const SMALLER = 0.82

/** Half across, seen from above, from its middle. */
function halfAcross(g: Geometry): number {
  const at = g.getAttribute('position')
  let r = 0
  for (let i = 0; i < at.count; i++) r = Math.max(r, Math.hypot(at.getX(i), at.getZ(i)))
  return r
}

/** One geometry of `middle` and `n` of `leaf` round it, all within `half` of its middle; both given are done with. Where there is no room for them it stays as it is. */
export function withLeaves(T: THREE, middle: Geometry, leaf: Geometry, n: number, half: number): Geometry {
  const [own, across] = [halfAcross(middle), halfAcross(leaf)]
  // (a leaf goes a little under a flower, and never out of the group's round)
  const biggest = Math.min(1, (half - own * 0.9) / (2 * across))
  if (n <= 0 || biggest < 0.35) {
    leaf.dispose()
    return middle
  }
  const all = [middle]
  for (let i = 0; i < n; i++) {
    const size = biggest * SMALLER ** i
    const far = own * 0.9 + across * size
    const turn = i * TURN + 0.6
    all.push(
      leaf
        .clone()
        .rotateY(i * 1.9)
        .scale(size, size, size)
        .translate(Math.cos(turn) * far, 0, Math.sin(turn) * far),
    )
  }
  leaf.dispose()
  const merged: Geometry = new T.BufferGeometry()
  for (const name of Object.keys(middle.attributes)) {
    const parts = all.map((g) => g.getAttribute(name))
    if (parts.some((p) => !p)) continue
    const size = parts[0]!.itemSize
    const values = new Float32Array(parts.reduce((sum, p) => sum + p.count, 0) * size)
    let to = 0
    for (const p of parts) for (let i = 0; i < p.count; i++) for (let c = 0; c < size; c++) values[to++] = p.getComponent(i, c)
    merged.setAttribute(name, new T.BufferAttribute(values, size))
  }
  const index: number[] = []
  let base = 0
  for (const g of all) {
    const count = g.getAttribute('position').count
    for (let i = 0; i < (g.index?.count ?? count); i++) index.push(base + (g.index ? g.index.getX(i) : i))
    base += count
    g.dispose()
  }
  merged.setIndex(index)
  return merged
}
