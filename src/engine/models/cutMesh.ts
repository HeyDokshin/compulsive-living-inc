/**
 * A mesh sawn through level at a height: what stands over the cut, closed with a flat end (a felled tree over its
 * stump). Pure: no three.js, tested in tests/engine/models/cut-mesh.test.ts.
 */

type Numbers = Float32Array<ArrayBufferLike> | Uint8Array<ArrayBufferLike>

export interface CutMesh {
  index: ArrayLike<number>
  /** `position` and `normal` (three numbers a point) and any others. */
  attributes: Record<string, { array: Numbers; size: number }>
}

export interface CutOutput {
  index: Uint32Array<ArrayBuffer>
  attributes: Record<string, { array: Float32Array<ArrayBuffer> | Uint8Array<ArrayBuffer>; size: number }>
}

/** What a point of the flat end has in place of what is at the rim: where it is from the middle of the end, and the rim's own point (none: the middle). */
export type CapPoint = (name: string, dx: number, dz: number) => readonly number[] | null

/** Points of the cut nearer to each other than this (of a unit) are one: a seam of the picture parts them. */
const SAME = 2000

/** What of `mesh` is over `height`. `cap`: what the points of the ends have; null for an attribute: the rim's. */
export function cutAbove(mesh: CutMesh, height: number, cap: CapPoint): CutOutput {
  const names = Object.keys(mesh.attributes)
  const pos = mesh.attributes.position!.array
  const y = (i: number) => pos[i * 3 + 1]!
  const out: Record<string, number[]> = {}
  for (const n of names) out[n] = []
  let count = 0
  const index: number[] = []

  const kept = new Int32Array(pos.length / 3).fill(-1)
  const keep = (i: number) => {
    if (kept[i]! < 0) {
      for (const n of names) {
        const { array, size } = mesh.attributes[n]!
        for (let c = 0; c < size; c++) out[n]!.push(array[i * size + c]!)
      }
      kept[i] = count++
    }
    return kept[i]!
  }
  const crossings = new Map<number, number>()
  const cross = (a: number, b: number) => {
    // (the same point from both sides of an edge)
    const [lo, hi] = a < b ? [a, b] : [b, a]
    const key = lo * kept.length + hi
    let at = crossings.get(key)
    if (at === undefined) {
      const k = (height - y(lo)) / (y(hi) - y(lo))
      for (const n of names) {
        const { array, size } = mesh.attributes[n]!
        for (let c = 0; c < size; c++) out[n]!.push(array[lo * size + c]! * (1 - k) + array[hi * size + c]! * k)
      }
      crossings.set(key, (at = count++))
    }
    return at
  }

  /** The rim: from which point to which, as the end that closes it goes round. */
  const rim: Array<readonly [number, number]> = []
  for (let f = 0; f < mesh.index.length; f += 3) {
    const face = [mesh.index[f]!, mesh.index[f + 1]!, mesh.index[f + 2]!]
    const over = face.filter((i) => y(i) >= height).length
    if (over === 0) continue
    if (over === 3) {
      index.push(keep(face[0]!), keep(face[1]!), keep(face[2]!))
      continue
    }
    const left: number[] = []
    let from = 0
    let to = 0
    for (let k = 0; k < 3; k++) {
      const a = face[k]!
      const b = face[(k + 1) % 3]!
      if (y(a) >= height) left.push(keep(a))
      if (y(a) >= height === y(b) >= height) continue
      const at = cross(a, b)
      left.push(at)
      if (y(a) >= height) from = at
      else to = at
    }
    for (let k = 2; k < left.length; k++) index.push(left[0]!, left[k - 1]!, left[k]!)
    rim.push([to, from])
  }

  const at = out.position!
  const key = (i: number) => `${Math.round(at[i * 3]! * SAME)},${Math.round(at[i * 3 + 2]! * SAME)}`
  const next = new Map<string, readonly [number, number]>()
  for (const edge of rim) next.set(key(edge[0]), edge)
  while (next.size) {
    const loop: number[] = []
    let edge = next.values().next().value
    while (edge) {
      next.delete(key(edge[0]))
      loop.push(edge[0])
      edge = next.get(key(edge[1]))
    }
    if (loop.length < 3) continue
    let mx = 0
    let mz = 0
    for (const i of loop) {
      mx += at[i * 3]! / loop.length
      mz += at[i * 3 + 2]! / loop.length
    }
    const middle = count
    const add = (i: number, x: number, z: number) => {
      for (const n of names) {
        const { size } = mesh.attributes[n]!
        const own = n === 'position' ? [x, height, z] : n === 'normal' ? [0, -1, 0] : cap(n, x - mx, z - mz)
        for (let c = 0; c < size; c++) out[n]!.push(own ? own[c]! : out[n]![i * size + c]!)
      }
      return count++
    }
    add(loop[0]!, mx, mz)
    for (const i of loop) add(i, at[i * 3]!, at[i * 3 + 2]!)
    for (let k = 0; k < loop.length; k++) index.push(middle, middle + 1 + k, middle + 1 + ((k + 1) % loop.length))
  }

  const attributes: CutOutput['attributes'] = {}
  for (const n of names) {
    const { array, size } = mesh.attributes[n]!
    attributes[n] = { array: array instanceof Uint8Array ? Uint8Array.from(out[n]!, Math.round) : Float32Array.from(out[n]!), size }
  }
  return { index: Uint32Array.from(index), attributes }
}
