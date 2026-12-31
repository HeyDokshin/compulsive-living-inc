/** Flat surfaces textured like a block's top face (the sea around the island, a pond's bed), kept in step with the atlas. */
import { BufferAttribute, BufferGeometry, Mesh } from 'three'
import type { EngineConfig } from '../engineConfig'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'
import { shapeBed, surfaceQuad, type SurfaceEdge } from './surfaceGrid'
import { inView, type CullView } from './ViewCull'

/** [x0, z0, x1, z1] or [x0, z0, x1, z1, cellSize] in world units. */
export type SurfaceRect = [number, number, number, number] | [number, number, number, number, number]

interface BlockSurface {
  mesh: Mesh
  blockId: string
  transparent: boolean
  bedY?: number
  cull?: { x: number; y: number; z: number; r: number }
}

/**
 * The quads of a surface. Each rect is split into cells (5th value, default: one quad) so vertex
 * effects such as world curvature can bend it smoothly.
 */
export function surfaceQuads(rects: SurfaceRect[], y: number, edge?: SurfaceEdge): { pos: number[]; uv: number[]; idx: number[] } {
  const pos: number[] = []
  const uv: number[] = []
  const idx: number[] = []
  for (const [x0, z0, x1, z1, cell] of rects) {
    const step = cell && cell > 0 ? cell : Math.max(x1 - x0, z1 - z0)
    // Index the samples so fractional cell sizes neither accumulate drift nor grow a sliver at the far edge.
    const nx = Math.ceil((x1 - x0) / step - 1e-9)
    const nz = Math.ceil((z1 - z0) / step - 1e-9)
    for (let cz = 0; cz < nz; cz++) {
      for (let cx = 0; cx < nx; cx++) {
        const ax = x0 + cx * step
        const az = z0 + cz * step
        const bx = cx + 1 === nx ? x1 : x0 + (cx + 1) * step
        const bz = cz + 1 === nz ? z1 : z0 + (cz + 1) * step
        surfaceQuad(pos, uv, idx, ax, az, bx, bz, y, edge)
      }
    }
  }
  return { pos, uv, idx }
}

export class BlockSurfaces {
  private readonly surfaces = new Set<BlockSurface>()

  constructor(
    private island: ChunkRenderer,
    private atlas: BlockAtlas,
    private palette: VoxelWorld['palette'],
    private cfg: EngineConfig,
  ) {}

  /** Rects are [x0, z0, x1, z1] in world units. */
  create(blockId: string, rects: SurfaceRect[], y: number, transparent: boolean, cull = false, depth = 0, edge?: SurfaceEdge): Mesh {
    const { pos, uv, idx } = surfaceQuads(rects, y, edge)
    const n = pos.length / 3
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    geo.setAttribute(
      'normal',
      new BufferAttribute(
        new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)),
        3,
      ),
    )
    geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
    geo.setAttribute('color', new BufferAttribute(new Float32Array(n * 3).fill(1), 3))
    geo.setAttribute('tile', new BufferAttribute(new Float32Array(n * 4), 4))
    geo.setAttribute('detail', new BufferAttribute(new Float32Array(n).fill(-1), 1))
    // how deep the water is (over the bed, or of the surface): its colour goes by it
    geo.setAttribute(
      'wetness',
      new BufferAttribute(
        new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : depth)),
        2,
      ),
    )
    geo.setIndex(idx)
    // (the land has two materials: this is the second's, it may lie under water; of a single one three asks no groups)
    geo.addGroup(0, idx.length, 1)
    const mesh = new Mesh(geo, transparent ? this.island.water : this.island.ground)
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    const entry: BlockSurface = { mesh, blockId, transparent }
    if (!transparent && depth > 0) entry.bedY = y
    this.updateTiles(entry)
    if (cull) {
      geo.computeBoundingSphere()
      const b = geo.boundingSphere!
      entry.cull = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }
    }
    this.surfaces.add(entry)
    mesh.addEventListener('removed', () => this.surfaces.delete(entry))
    return mesh
  }

  /** Call after the atlas changed. */
  refresh(): void {
    for (const s of this.surfaces) this.updateTiles(s)
  }

  /** Hide the surfaces out of the picture (layers, not `visible`: the owner decides whether a surface is shown at all). */
  cull(view: CullView): void {
    for (const s of this.surfaces) if (s.cull) s.mesh.layers.mask = inView(view, s.cull.x, s.cull.y, s.cull.z, s.cull.r) ? 1 : 0
  }

  private updateTiles(s: BlockSurface): void {
    const table = this.atlas.table
    const t = table.tiles
    const num = this.palette.peek(s.blockId)
    const base = num !== undefined && (num * 6 + 2) * 4 + 3 < t.length ? (num * 6 + 2) * 4 : 8
    const attr = s.mesh.geometry.getAttribute('tile') as BufferAttribute
    for (let i = 0; i < attr.count; i++) attr.setXYZW(i, t[base]!, t[base + 1]!, t[base + 2]!, t[base + 3]!)
    attr.needsUpdate = true
    // the rounded island: the block's own color and detail instead of the pixel tile (water is white: the shader colors it)
    const round = !!this.island.round
    const geo = s.mesh.geometry
    if (s.bedY !== undefined) {
      const pos = geo.getAttribute('position')
      const normal = geo.getAttribute('normal')
      const tr = this.cfg.render.terrain
      shapeBed(pos.array as Float32Array, normal.array as Float32Array, s.bedY, round ? tr.swell : 0, tr.swellScale)
      pos.needsUpdate = normal.needsUpdate = true
      if (s.cull) {
        geo.computeBoundingSphere()
        const b = geo.boundingSphere!
        s.cull = { x: b.center.x, y: b.center.y, z: b.center.z, r: b.radius }
      }
    }
    s.mesh.material = s.transparent ? this.island.water : this.island.ground
    const col = s.mesh.geometry.getAttribute('color') as BufferAttribute
    const det = s.mesh.geometry.getAttribute('detail') as BufferAttribute
    const ok = round && !s.transparent && num !== undefined && table.topColor && num * 3 + 2 < table.topColor.length
    for (let i = 0; i < col.count; i++) {
      if (ok) col.setXYZ(i, table.topColor![num * 3]!, table.topColor![num * 3 + 1]!, table.topColor![num * 3 + 2]!)
      else col.setXYZ(i, 1, 1, 1)
      det.setX(i, ok && table.detailTop ? table.detailTop[num]! : -1)
    }
    col.needsUpdate = true
    det.needsUpdate = true
  }

  dispose(): void {
    for (const s of this.surfaces) {
      s.mesh.removeFromParent()
      s.mesh.geometry.dispose()
    }
    this.surfaces.clear()
  }
}
