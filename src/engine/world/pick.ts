/** Voxel ray casting for mouse picking (pure). */

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface VoxelHit {
  x: number
  y: number
  z: number
  /** Normal of the face the ray entered through. */
  face: [number, number, number]
  /** Distance along the ray. */
  t: number
}

/** Amanatides–Woo grid traversal: first cell where `hit` is true, or null. */
export function raycastVoxels(o: Vec3, d: Vec3, hit: (x: number, y: number, z: number) => boolean, maxDist: number): VoxelHit | null {
  let x = Math.floor(o.x)
  let y = Math.floor(o.y)
  let z = Math.floor(o.z)
  const stepX = Math.sign(d.x)
  const stepY = Math.sign(d.y)
  const stepZ = Math.sign(d.z)
  const tDeltaX = stepX ? Math.abs(1 / d.x) : Infinity
  const tDeltaY = stepY ? Math.abs(1 / d.y) : Infinity
  const tDeltaZ = stepZ ? Math.abs(1 / d.z) : Infinity
  const frac = (v: number, s: number) => (s > 0 ? Math.floor(v) + 1 - v : v - Math.floor(v))
  let tMaxX = stepX ? frac(o.x, stepX) * tDeltaX : Infinity
  let tMaxY = stepY ? frac(o.y, stepY) * tDeltaY : Infinity
  let tMaxZ = stepZ ? frac(o.z, stepZ) * tDeltaZ : Infinity
  let face: [number, number, number] = [0, 0, 0]
  let t = 0
  while (t <= maxDist) {
    if (hit(x, y, z)) return { x, y, z, face, t }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      x += stepX
      t = tMaxX
      tMaxX += tDeltaX
      face = [-stepX, 0, 0]
    } else if (tMaxY < tMaxZ) {
      y += stepY
      t = tMaxY
      tMaxY += tDeltaY
      face = [0, -stepY, 0]
    } else {
      z += stepZ
      t = tMaxZ
      tMaxZ += tDeltaZ
      face = [0, 0, -stepZ]
    }
  }
  return null
}

export interface Curvature {
  /** uCurve: y drops by k·d² where d is the distance along `forward` from `center`. */
  k: number
  center: Vec3
  forward: { x: number; z: number }
}

/**
 * Pick through a "rolling world": the screen shows each point lowered by k·d².
 * Raise the ray by the drop at the previous hit and cast again (converges in a few steps).
 */
export function pickCurved(o: Vec3, d: Vec3, hit: (x: number, y: number, z: number) => boolean, maxDist: number, curve?: Curvature): VoxelHit | null {
  return castCurved(o, d, (from) => raycastVoxels(from, d, hit, maxDist), curve)
}

/** How much higher the ray has to run to meet, `t` along it, what the rolled world shows there. */
export function rolledBy(o: Vec3, d: Vec3, t: number, curve?: Curvature): number {
  if (!curve || curve.k <= 0) return 0
  const away = (o.x + d.x * t - curve.center.x) * curve.forward.x + (o.z + d.z * t - curve.center.z) * curve.forward.z
  return curve.k * away * away
}

/** `pickCurved` for any caster (the voxels, the smooth ground): `cast` takes the ray's origin, the direction stays. */
export function castCurved(o: Vec3, d: Vec3, cast: (from: Vec3) => VoxelHit | null, curve?: Curvature): VoxelHit | null {
  let h = cast(o)
  if (!curve || curve.k <= 0 || !h) return h
  for (let i = 0; i < 4 && h; i++) {
    const next = cast({ x: o.x, y: o.y + rolledBy(o, d, h.t, curve), z: o.z })
    if (!next || (next.x === h.x && next.y === h.y && next.z === h.z)) return next ?? h
    h = next
  }
  return h
}

/** The ray is followed this little way (blocks) into what it met: a point on a cell's very top lies in no cell yet. */
const TOUCH = 0.05

/** The empty cells on a ray's way. Asked for every frame while the camera moves: the cells of one answer are used again for the next. */
export class CellsPassed {
  private readonly cells: Vec3[] = []
  private readonly made: Vec3[] = []
  private readonly start = { x: 0, y: 0, z: 0 }

  constructor(private readonly empty: (x: number, y: number, z: number) => boolean) {}

  private readonly pass = (x: number, y: number, z: number): boolean => {
    if (!this.empty(x, y, z)) return false
    const c = (this.made[this.cells.length] ??= { x, y, z })
    c.x = x
    c.y = y
    c.z = z
    this.cells.push(c)
    return false
  }

  /** Those over the ray's last `back` blocks before what it meets `t` away, the first of them first. */
  before(o: Vec3, d: Vec3, t: number, back: number): readonly Vec3[] {
    const from = Math.max(0, t - back)
    this.start.x = o.x + d.x * from
    this.start.y = o.y + d.y * from
    this.start.z = o.z + d.z * from
    this.cells.length = 0
    raycastVoxels(this.start, d, this.pass, t - from + TOUCH)
    return this.cells
  }
}

/** Where a ray met the drawn, smooth ground, and which way the surface faces there. */
export interface SurfaceHit {
  t: number
  point: Vec3
  normal: Vec3
}

/**
 * The block under a point of the smooth ground. The rounded surface lies inside its blocks (a kerb
 * is cut back, a slope runs across the corners), so a voxel ray can take the cell above or beside
 * the one the cursor shows: the block just behind the surface is the one meant. The face is the
 * surface's main direction (a block put there goes on top, or beside on a wall).
 */
export function cellUnderSurface(h: SurfaceHit, d: Vec3, solid: (x: number, y: number, z: number) => boolean): VoxelHit | null {
  const { point: p, normal: n } = h
  for (const depth of SURFACE_DEPTHS) {
    const x = Math.floor(p.x - n.x * depth)
    const y = Math.floor(p.y - n.y * depth)
    const z = Math.floor(p.z - n.z * depth)
    if (solid(x, y, z)) return { x, y, z, face: mainAxis(n), t: h.t }
  }
  // a thin edge: the first block a little further along the ray
  const x = Math.floor(p.x + d.x * 0.35)
  const y = Math.floor(p.y + d.y * 0.35)
  const z = Math.floor(p.z + d.z * 0.35)
  return solid(x, y, z) ? { x, y, z, face: mainAxis(n), t: h.t } : null
}

/** How far behind the surface (blocks) to look for its block: just under it, then deeper. */
const SURFACE_DEPTHS = [0.3, 0.7]

function mainAxis(n: Vec3): [number, number, number] {
  const ax = Math.abs(n.x)
  const ay = Math.abs(n.y)
  const az = Math.abs(n.z)
  if (ay >= ax && ay >= az) return [0, n.y < 0 ? -1 : 1, 0]
  if (ax >= az) return [n.x < 0 ? -1 : 1, 0, 0]
  return [0, 0, n.z < 0 ? -1 : 1]
}

/**
 * The voxel ray or the smooth ground, whichever the eye meets: the ground when it is in front of
 * the voxel hit or no more than `behind` blocks behind it (the drawn ground is cut back from the
 * blocks' corners); the voxel hit when something not drawn as ground stands in front (water's
 * surface, a block skipped by the ground).
 */
export function nearestPick(voxel: VoxelHit | null, ground: VoxelHit | null, behind: number): VoxelHit | null {
  if (!ground) return voxel
  if (!voxel || ground.t <= voxel.t + behind) return ground
  return voxel
}
