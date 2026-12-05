import { BufferAttribute, BufferGeometry, FrontSide, Ray } from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { describe, expect, it } from 'vitest'
import { meshChunkRound } from '../src/engine/world/mesher/roundMesher'
import { castCurved, cellUnderSurface, nearestPick, raycastVoxels, type Vec3 } from '../src/engine/world/pick'

const GRASS = 1
const table = {
  kind: new Uint8Array([0, 1]),
  tiles: new Float32Array(24),
  liquid: new Uint8Array([0, 0]),
  topColor: new Float32Array([0, 0, 0, 0.4, 0.8, 0.3]),
  sideColor: new Float32Array([0, 0, 0, 0.7, 0.5, 0.3]),
  detailTop: new Int16Array([-1, 0]),
  detailSide: new Int16Array([-1, 1]),
}
const H = 12
const PAD = 3
// ground up to y 4 (stands at 5), a 6 × 6 plateau one higher at x 5…10, z 5…10
const solid = (x: number, y: number, z: number) => y >= 0 && (y <= 4 || (y === 5 && x >= 5 && x < 11 && z >= 5 && z < 11))

/** The rounded ground of one chunk as the game draws it, and its hierarchy. */
function ground(): MeshBVH {
  const PX = 16 + PAD * 2
  const vol = new Uint16Array(PX * PX * (H + 2))
  for (let y = 0; y < H; y++)
    for (let z = -PAD; z < 16 + PAD; z++) for (let x = -PAD; x < 16 + PAD; x++) vol[x + PAD + (z + PAD) * PX + (y + 1) * PX * PX] = solid(x, y, z) ? GRASS : 0
  const m = meshChunkRound({
    vol,
    sx: 16,
    sy: H,
    sz: 16,
    pad: PAD,
    table,
    round: { subdiv: 3, smoothAcross: 6, smoothUp: 0, keep: 0.62, ao: 0.4, bevel: 0.85 },
    origin: [0, 0],
  }).opaque
  const geo = new BufferGeometry()
  geo.setAttribute('position', new BufferAttribute(m.position, 3))
  geo.setIndex(new BufferAttribute(m.index, 1))
  return new MeshBVH(geo, { indirect: true })
}

describe('picking on the drawn ground', () => {
  const bvh = ground()
  const ray = new Ray()
  const cast = (o: Vec3, d: Vec3) => {
    ray.origin.set(o.x, o.y, o.z)
    ray.direction.set(d.x, d.y, d.z)
    const h = bvh.raycastFirst(ray, FrontSide)
    if (!h?.face) return null
    return cellUnderSurface({ t: h.distance, point: h.point, normal: h.face.normal }, d, solid)
  }
  const down = { x: 0, y: -1, z: 0 }

  it('takes the block under the rounded corner, not the corner block the voxels still have', () => {
    // the plateau's corner block (5, 5, 5) is cut round: the drawn ground there is the lower level
    const o = { x: 5.1, y: 10, z: 5.1 }
    expect(raycastVoxels(o, down, solid, 50)).toMatchObject({ x: 5, y: 5, z: 5 })
    const g = cast(o, down)
    expect(g).toMatchObject({ x: 5, y: 4, z: 5, face: [0, 1, 0] })
    // the drawn ground is behind the voxel hit there, but near enough to be what the eye meets
    expect(nearestPick(raycastVoxels(o, down, solid, 50), g, 1.2)).toBe(g)
  })

  it('agrees with the voxels on flat ground, and finds the face of a wall', () => {
    expect(cast({ x: 8.5, y: 10, z: 8.5 }, down)).toMatchObject({ x: 8, y: 5, z: 8, face: [0, 1, 0] })
    expect(cast({ x: 2.5, y: 10, z: 2.5 }, down)).toMatchObject({ x: 2, y: 4, z: 2 })
    // level with the plateau's side, looking at it from the west: the wall of (5, 5, 8)
    const side = cast({ x: 1, y: 5.4, z: 8.5 }, { x: 1, y: 0, z: 0 })
    expect(side).toMatchObject({ x: 5, y: 5, z: 8, face: [-1, 0, 0] })
  })

  it('follows the curve of the world, as the voxel pick does', () => {
    const k = 0.01
    const curve = { k, center: { x: 0, y: 0, z: 0 }, forward: { x: 1, z: 0 } }
    // the plateau's top at x 8.5 is drawn lower by k·8.5²; a slanted ray through that drawn point
    const d = { x: Math.SQRT1_2, y: -Math.SQRT1_2, z: 0 }
    const drawn = { x: 8.5, y: 6 - k * 8.5 * 8.5, z: 8.5 }
    const o = { x: drawn.x - d.x * 10, y: drawn.y - d.y * 10, z: drawn.z }
    // straight, it meets the unbent top short of there; lifted by the curve, at the drawn point
    expect(cast(o, d)).toMatchObject({ x: 7, y: 5, z: 8 })
    expect(castCurved(o, d, (from) => cast(from, d), curve)).toMatchObject({ x: 8, y: 5, z: 8 })
  })

  it('keeps the voxel hit when the ground lies far behind it (the water over a bed)', () => {
    const water = { x: 1, y: 6, z: 1, face: [0, 1, 0] as [number, number, number], t: 3 }
    const bed = { x: 1, y: 2, z: 1, face: [0, 1, 0] as [number, number, number], t: 7 }
    expect(nearestPick(water, bed, 1.2)).toBe(water)
    expect(nearestPick(null, bed, 1.2)).toBe(bed)
    expect(nearestPick(water, null, 1.2)).toBe(water)
  })
})
