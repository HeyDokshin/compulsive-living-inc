import type { PluginApi } from '@sdk'

type Point = { x: number; y: number; z: number }
type Level = (x: number, z: number) => number
type Segment = (wet: boolean, ax: number, ay: number, az: number, bx: number, by: number, bz: number) => void

/** Split at column edges first, then at that column's actual liquid surface.
 * The wet and dry segments share the crossing vertex, even at a waterfall or the shore. */
export function splitLine(points: Float32Array, level: Level, emit: Segment) {
  for (let i = 0; i + 5 < points.length; i += 3) {
    const x = points[i]!,
      y = points[i + 1]!,
      z = points[i + 2]!
    const dx = points[i + 3]! - x,
      dy = points[i + 4]! - y,
      dz = points[i + 5]! - z
    if (dx === 0 && dy === 0 && dz === 0) continue
    let from = 0
    while (from < 1 - 1e-8) {
      // At an exact integer boundary, probe the outgoing side.
      const cx = Math.floor(x + dx * from + Math.sign(dx) * 1e-8)
      const cz = Math.floor(z + dz * from + Math.sign(dz) * 1e-8)
      const tx = dx === 0 ? Infinity : (cx + (dx > 0 ? 1 : 0) - x) / dx
      const tz = dz === 0 ? Infinity : (cz + (dz > 0 ? 1 : 0) - z) / dz
      const to = Math.min(1, tx, tz)
      if (to <= from) break
      const h = level(cx, cz)
      const cross = dy === 0 ? Infinity : (h - y) / dy
      const mid = cross > from && cross < to ? cross : to
      emit(y + dy * (from + mid) * 0.5 < h, x + dx * from, y + dy * from, z + dz * from, x + dx * mid, y + dy * mid, z + dz * mid)
      if (mid < to) emit(y + dy * (mid + to) * 0.5 < h, x + dx * mid, y + dy * mid, z + dz * mid, x + dx * to, y + dy * to, z + dz * to)
      from = to
    }
  }
}

/** The wet part is drawn before the transparent water, the air part after it.
 * Both borrow the game's curvature so the two ends stay on their voxel models. */
export function fishingLine(api: PluginApi, level: Level) {
  const T = api.render.three
  const group = new T.Group()
  const part = (wet: boolean) => {
    const material = api.render.stylize(
      new T.LineBasicMaterial({
        color: wet ? '#89b9bf' : '#f4f0e6',
        transparent: true,
        opacity: wet ? 0.56 : 0.85,
        depthWrite: false,
      }),
    )
    const geometry = new T.BufferGeometry()
    let data = new Float32Array(128 * 6)
    let attribute = new T.BufferAttribute(data, 3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position', attribute)
    const mesh = new T.LineSegments(geometry, material)
    mesh.name = wet ? 'fishing:line-underwater' : 'fishing:line-air'
    mesh.frustumCulled = false
    mesh.renderOrder = wet ? -1 : 2
    group.add(mesh)
    let count = 0
    return {
      reset() {
        count = 0
      },
      append(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
        if (count * 6 + 6 > data.length) {
          // A long or modded rod can span additional columns. Replace the old GPU buffer safely.
          const next = new Float32Array(data.length * 2)
          next.set(data)
          geometry.dispose()
          data = next
          attribute = new T.BufferAttribute(data, 3).setUsage(T.DynamicDrawUsage)
          geometry.setAttribute('position', attribute)
        }
        const p = count++ * 6
        data[p] = ax
        data[p + 1] = ay
        data[p + 2] = az
        data[p + 3] = bx
        data[p + 4] = by
        data[p + 5] = bz
      },
      finish() {
        geometry.setDrawRange(0, count * 2)
        mesh.visible = count > 0
        attribute.needsUpdate = true
      },
      dispose() {
        geometry.dispose()
        material.dispose()
      },
    }
  }
  const wet = part(true),
    dry = part(false)
  const emit: Segment = (under, ax, ay, az, bx, by, bz) => (under ? wet : dry).append(ax, ay, az, bx, by, bz)
  api.onDispose(() => {
    group.removeFromParent()
    wet.dispose()
    dry.dispose()
  })
  return {
    group,
    update(points: Float32Array) {
      wet.reset()
      dry.reset()
      splitLine(points, level, emit)
      wet.finish()
      dry.finish()
    },
  }
}

/** Recover the crossing position and velocity from consecutive mouth positions.
 * A frame can straddle the whole boundary without emitting at the later, airborne position. */
export function liftCrossing(from: Point, to: Point, surface: number, dt: number) {
  if (dt <= 0 || from.y > surface || to.y <= surface) return null
  const k = (surface - from.y) / (to.y - from.y)
  return {
    at: { x: from.x + (to.x - from.x) * k, y: surface, z: from.z + (to.z - from.z) * k },
    velocity: { x: (to.x - from.x) / dt, y: (to.y - from.y) / dt, z: (to.z - from.z) / dt },
  }
}
