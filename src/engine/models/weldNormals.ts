/**
 * Smooth normals for a thing whose file has none. A file repeats a point for every colour that meets
 * there, so points are told by their place, not by their number: the mean of the faces around, by area.
 *
 * Pure: no three.js. Tested in Vitest.
 */
export function weldedNormals(position: ArrayLike<number>, index: ArrayLike<number>): Float32Array<ArrayBuffer> {
  const count = position.length / 3
  const place = new Uint32Array(count)
  const seen = new Map<string, number>()
  for (let i = 0; i < count; i++) {
    const key = `${position[i * 3]!.toFixed(4)},${position[i * 3 + 1]!.toFixed(4)},${position[i * 3 + 2]!.toFixed(4)}`
    const first = seen.get(key)
    if (first === undefined) seen.set(key, i)
    place[i] = first ?? i
  }
  const sum = new Float32Array(count * 3)
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]! * 3
    const b = index[t + 1]! * 3
    const c = index[t + 2]! * 3
    const ux = position[b]! - position[a]!
    const uy = position[b + 1]! - position[a + 1]!
    const uz = position[b + 2]! - position[a + 2]!
    const wx = position[c]! - position[a]!
    const wy = position[c + 1]! - position[a + 1]!
    const wz = position[c + 2]! - position[a + 2]!
    for (const o of [a, b, c]) {
      const p = place[o / 3]! * 3
      sum[p] = sum[p]! + uy * wz - uz * wy
      sum[p + 1] = sum[p + 1]! + uz * wx - ux * wz
      sum[p + 2] = sum[p + 2]! + ux * wy - uy * wx
    }
  }
  const out = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    const p = place[i]! * 3
    const l = Math.hypot(sum[p]!, sum[p + 1]!, sum[p + 2]!) || 1
    for (let c = 0; c < 3; c++) out[i * 3 + c] = sum[p + c]! / l
  }
  return out
}
