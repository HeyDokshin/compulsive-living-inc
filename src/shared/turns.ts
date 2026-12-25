/** Turns in space as four numbers, without three.js and without a new object a turn (pure). */
export type Quat = [number, number, number, number]
export type Vec = [number, number, number]

/** a × b, into `out` (which may be either). */
export function times(a: Quat, b: Quat, out: Quat): Quat {
  const [ax, ay, az, aw] = a
  const [bx, by, bz, bw] = b
  out[0] = aw * bx + ax * bw + ay * bz - az * by
  out[1] = aw * by - ax * bz + ay * bw + az * bx
  out[2] = aw * bz + ax * by - ay * bx + az * bw
  out[3] = aw * bw - ax * bx - ay * by - az * bz
  return out
}

/** Turned by `q` (or back by it), in place. */
export function rotate(v: Vec, q: Quat, back = false): Vec {
  const [x, y, z] = v
  const s = back ? -1 : 1
  const [qx, qy, qz, qw] = [q[0] * s, q[1] * s, q[2] * s, q[3]]
  const tx = 2 * (qy * z - qz * y)
  const ty = 2 * (qz * x - qx * z)
  const tz = 2 * (qx * y - qy * x)
  v[0] = x + qw * tx + qy * tz - qz * ty
  v[1] = y + qw * ty + qz * tx - qx * tz
  v[2] = z + qw * tz + qx * ty - qy * tx
  return v
}

/** The shortest turn from one direction to another. */
export function between(ax: number, ay: number, az: number, bx: number, by: number, bz: number, out: Quat): Quat {
  const a = Math.hypot(ax, ay, az) || 1
  const b = Math.hypot(bx, by, bz) || 1
  const w = a * b + ax * bx + ay * by + az * bz
  out[0] = ay * bz - az * by
  out[1] = az * bx - ax * bz
  out[2] = ax * by - ay * bx
  out[3] = Math.max(w, 1e-6)
  const l = Math.hypot(out[0], out[1], out[2], out[3])
  for (let i = 0; i < 4; i++) out[i as 0]! /= l
  return out
}

/** Round y (to the left), then z (nose up), then x (over to the right side). */
export function euler(yaw: number, pitch: number, roll: number, out: Quat): Quat {
  const [cy, sy, cz, sz, cx, sx] = [Math.cos(yaw / 2), Math.sin(yaw / 2), Math.cos(pitch / 2), Math.sin(pitch / 2), Math.cos(roll / 2), Math.sin(roll / 2)]
  out[0] = cy * cz * sx + sy * sz * cx
  out[1] = sy * cz * cx + cy * sz * sx
  out[2] = cy * sz * cx - sy * cz * sx
  out[3] = cy * cz * cx - sy * sz * sx
  return out
}
