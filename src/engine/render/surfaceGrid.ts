import { swellAt } from '../world/land/swell'

/** A surface may meet a finer grid along one side. Give both sides exactly
 * the same vertices before the vertex shader bends the world. */
export type SurfaceEdge = (x0: number, z0: number, x1: number, z1: number) => number

export function surfaceQuad(pos: number[], uv: number[], idx: number[], ax: number, az: number, bx: number, bz: number, y: number, edge?: SurfaceEdge) {
  const s = pos.length / 3
  const north = edge?.(ax, az, bx, az) ?? 1
  const east = edge?.(bx, az, bx, bz) ?? 1
  const south = edge?.(ax, bz, bx, bz) ?? 1
  const west = edge?.(ax, az, ax, bz) ?? 1
  if (north + east + south + west === 4) {
    pos.push(ax, y, az, bx, y, az, bx, y, bz, ax, y, bz)
    uv.push(ax, az, bx, az, bx, bz, ax, bz)
    idx.push(s, s + 2, s + 1, s, s + 3, s + 2)
    return
  }
  const vertex = (x: number, z: number) => {
    pos.push(x, y, z)
    uv.push(x, z)
  }
  for (let i = 0; i < north; i++) vertex(ax + ((bx - ax) * i) / north, az)
  for (let i = 0; i < east; i++) vertex(bx, az + ((bz - az) * i) / east)
  for (let i = 0; i < south; i++) vertex(bx - ((bx - ax) * i) / south, bz)
  for (let i = 0; i < west; i++) vertex(ax, bz - ((bz - az) * i) / west)
  const center = pos.length / 3
  vertex((ax + bx) / 2, (az + bz) / 2)
  for (let i = s; i < center; i++) idx.push(center, i + 1 === center ? s : i + 1, i)
}

/** Match the height and normal of the last landMesher row under the water.
 * Keep the original level so changing terrain settings never compounds displacement. */
export function shapeBed(pos: Float32Array, normals: Float32Array, y: number, height: number, scale: number) {
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i]!,
      z = pos[i + 2]!
    const lift = swellAt(x, z, height, scale)
    pos[i + 1] = y + lift
    const nx = (lift - swellAt(x + 0.1, z, height, scale)) / 0.1
    const nz = (lift - swellAt(x, z + 0.1, height, scale)) / 0.1
    const length = Math.hypot(nx, 1, nz)
    normals[i] = nx / length
    normals[i + 1] = 1 / length
    normals[i + 2] = nz / length
  }
}
