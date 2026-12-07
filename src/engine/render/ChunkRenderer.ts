import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  FrontSide,
  type Material,
  Mesh,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
  Ray,
  Vector3,
} from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import type { SurfaceHit, Vec3 } from '../world/pick'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { MesherPool } from '../world/mesher/MesherPool'
import type { MeshBuffers, TintParams } from '../world/mesher/mesher'
import type { RoundParams } from '../world/mesher/roundMesher'
import type { BlockAtlas } from './BlockAtlas'
import { createTerrainMaterial, createWaterMaterial, terrainUniforms } from './terrainMaterial'
import { createVoxelMaterial } from './voxelMaterial'

interface ChunkMeshes {
  opaque?: Mesh
  transparent?: Mesh
  /** The ground shape being dissolved away (the new one in `opaque` dissolves in) and when it began. */
  fading?: Mesh
  fadeStart?: number
  progress?: number
}

/** Keeps one opaque + one transparent mesh per chunk in sync with the world, meshing in workers. */
export class ChunkRenderer {
  readonly group = new Group()
  readonly opaqueMaterial: MeshLambertMaterial
  readonly transparentMaterial: MeshLambertMaterial
  /** The rounded island's ground and water (style 'round'). */
  readonly roundMaterial: MeshLambertMaterial = createTerrainMaterial()
  readonly roundWaterMaterial: MeshStandardMaterial = createWaterMaterial()
  private readonly dissolveIn = createTerrainMaterial('in')
  private readonly dissolveOut = createTerrainMaterial('out')
  /** Seconds edited ground takes to dissolve into its new shape (0 = at once). */
  editFade = 0.4
  /** Chunks whose ground is dissolving. */
  private fades = new Set<ChunkMeshes>()
  /** Rounded island (no pixel textures) when set; blocks otherwise. Change → call reset(). */
  round: RoundParams | null = null
  aoCurve: [number, number, number, number] = [0.5, 0.68, 0.84, 1]
  /** See MeshInput.maxMerge. Change → call remeshAll(). */
  maxMerge = Infinity
  /** Lawn color patches (origin is filled per chunk). Change → call remeshAll(). */
  tint?: Omit<TintParams, 'origin'>
  private meshes = new Map<number, ChunkMeshes>()
  private inFlight = new Set<number>()
  private epoch = 0
  private borders?: LineSegments
  /** Chunks meshed since start (debug stat). */
  meshedCount = 0
  private focus = { x: 0, z: 0 }
  /** Which chunks may be drawn (interiors hide the island and vice versa). */
  isVisible: (cx: number, cz: number) => boolean = () => true
  /** Can a ball show up in the picture? (set by the Renderer; knows about the curved world) */
  inView: (x: number, y: number, z: number, r: number) => boolean = () => true

  constructor(
    readonly world: VoxelWorld,
    private atlas: BlockAtlas,
    private pool: MesherPool,
  ) {
    this.group.name = 'chunks'
    this.opaqueMaterial = createVoxelMaterial(atlas.texture)
    this.transparentMaterial = createVoxelMaterial(atlas.texture, { transparent: true, opacity: 0.78 })
  }

  set waterOpacity(v: number) {
    this.transparentMaterial.opacity = v
    // the rounded water owns its alpha (by depth: `render.water`)
  }

  /** Materials for the current style. */
  get ground(): MeshLambertMaterial {
    return this.round ? this.roundMaterial : this.opaqueMaterial
  }

  get water(): MeshLambertMaterial | MeshStandardMaterial {
    return this.round ? this.roundWaterMaterial : this.transparentMaterial
  }

  /** Forget all meshes (world was recreated). */
  reset(): void {
    this.epoch++
    for (const m of this.meshes.values()) this.disposeChunk(m)
    this.meshes.clear()
    this.inFlight.clear()
    this.world.markAllDirty()
    if (this.borders) this.setBorders(true)
  }

  /** Rebuild every chunk mesh, keeping the old meshes on screen until the new ones arrive. */
  remeshAll(): void {
    this.world.markAllDirty()
  }

  private picked: number[] = []
  private pickedDist: number[] = []

  /** Send dirty chunks to the mesher pool, nearest to `focus` first without sorting the full dirty set. */
  update(focusX = this.focus.x, focusZ = this.focus.z): void {
    this.focus.x = focusX
    this.focus.z = focusZ
    const world = this.world
    if (!world.dirty.size) return
    const free = this.pool.capacity - this.inFlight.size
    if (free <= 0) return
    const n = pickNearestChunks(world.dirty, this.inFlight, free, world.chunks.length, (ci) => distSq(world, ci, focusX, focusZ), this.picked, this.pickedDist)
    for (let i = 0; i < n; i++) {
      const ci = this.picked[i]!
      world.dirty.delete(ci)
      this.inFlight.add(ci)
      const epoch = this.epoch
      const table = this.atlas.table
      const tint = this.tint ? { ...this.tint, origin: [world.chunks[ci]!.cx * 16, world.chunks[ci]!.cz * 16] as [number, number] } : undefined
      const round = this.round
      // blocks of the neighbours the blur and the normals read (and that make them remesh when edited)
      const pad = round ? Math.ceil((round.smoothAcross + 2) / round.subdiv) + 1 : 1
      world.neighbourReach = pad
      this.pool
        .mesh(
          round
            ? {
                mode: 'round',
                vol: world.paddedVolume(ci, undefined, pad),
                sx: 16,
                sy: world.height,
                sz: 16,
                pad,
                round,
                tint,
                origin: [world.chunks[ci]!.cx * 16, world.chunks[ci]!.cz * 16],
                table: {
                  kind: table.kind.slice(),
                  tiles: new Float32Array(0),
                  liquid: table.liquid?.slice(),
                  tint: table.tint?.slice(),
                  topColor: table.topColor?.slice(),
                  sideColor: table.sideColor?.slice(),
                  detailTop: table.detailTop?.slice(),
                  detailSide: table.detailSide?.slice(),
                },
              }
            : {
                vol: world.paddedVolume(ci),
                sx: 16,
                sy: world.height,
                sz: 16,
                table: { kind: table.kind.slice(), tiles: table.tiles.slice(), liquid: table.liquid?.slice(), tint: table.tint?.slice() },
                tint,
                aoCurve: this.aoCurve,
                maxMerge: this.maxMerge,
              },
        )
        .then((out) => {
          if (epoch !== this.epoch) return // reset() already forgot this job
          this.inFlight.delete(ci)
          const c = world.chunks[ci]!
          const meshes = this.meshes.get(ci) ?? {}
          const old = meshes.opaque
          if (this.round && this.editFade > 0 && old?.visible && out.opaque.index.length) {
            // the old shape stays to dissolve away under the new one
            this.endFade(meshes)
            old.material = this.dissolveOut
            meshes.fading = old
            meshes.fadeStart = performance.now()
            meshes.progress = 0
            meshes.opaque = this.replace(undefined, out.opaque, this.dissolveIn, c.cx, c.cz)
            meshes.opaque!.castShadow = true
            meshes.opaque!.onBeforeRender = this.setDissolve
            old.onBeforeRender = this.setDissolve
            old.userData.fade = meshes
            meshes.opaque!.userData.fade = meshes
            this.fades.add(meshes)
          } else {
            this.endFade(meshes)
            meshes.opaque = this.replace(meshes.opaque, out.opaque, this.ground, c.cx, c.cz)
          }
          meshes.transparent = this.replace(meshes.transparent, out.transparent, this.water, c.cx, c.cz)
          this.meshes.set(ci, meshes)
          this.meshedCount++
          // Keep the pipeline full without waiting for the next frame (matters in background tabs).
          this.update()
        })
        .catch((e) => {
          if (epoch !== this.epoch) return
          this.inFlight.delete(ci)
          world.dirty.add(ci) // retry on the next update
          console.error('[chunks] meshing failed', e)
        })
    }
  }

  /** Before a dissolving mesh is drawn: its progress into the shared uniform. */
  private setDissolve = setDissolve

  /** Done dissolving (or interrupted): drop the old shape, the new one becomes plain ground. */
  private endFade(m: ChunkMeshes): void {
    if (!m.fading) return
    m.fading.removeFromParent()
    m.fading.geometry.dispose()
    m.fading = undefined
    if (m.opaque) {
      m.opaque.material = this.ground
      m.opaque.onBeforeRender = noop
    }
    this.fades.delete(m)
  }

  /** Every frame: show the chunks that are allowed and in the picture. */
  cull(): void {
    if (this.fades.size) {
      const now = performance.now()
      for (const m of this.fades) {
        m.progress = (now - m.fadeStart!) / (this.editFade * 1000)
        if (m.progress >= 1) this.endFade(m)
      }
    }
    const half = this.world.height / 2
    const r = Math.hypot(8, half, 8)
    for (const [ci, m] of this.meshes) {
      const c = this.world.chunks[ci]
      if (!c) continue
      const v = this.isVisible(c.cx, c.cz) && this.inView(this.world.originX + c.cx * 16 + 8, half, this.world.originZ + c.cz * 16 + 8, r)
      if (m.opaque) m.opaque.visible = v
      if (m.fading) m.fading.visible = v
      if (m.transparent) m.transparent.visible = v
    }
  }

  /**
   * Where a ray (world space, before the world's curve) meets the drawn rounded ground first, within
   * `far`: null in the blocks style or when it misses. Each chunk's ground gets its bounding volume
   * hierarchy the first time a ray reaches it (a few milliseconds, once per meshing).
   */
  raycastGround(o: Vec3, d: Vec3, far: number): SurfaceHit | null {
    if (!this.round) return null
    const ray = this.ray
    // a chunk's ground, in its own space (a little bigger: the snow and the rounding may stick out)
    const box = this.box
    box.min.set(-1, -1, -1)
    box.max.set(17, this.world.height + 1, 17)
    // the chunks the ray passes, nearest first: one is built only when the ray gets that far
    const near = this.near
    near.length = 0
    for (const m of this.meshes.values()) {
      const mesh = m.opaque
      if (!mesh?.visible) continue
      const at = mesh.position
      ray.origin.set(o.x - at.x, o.y - at.y, o.z - at.z)
      ray.direction.set(d.x, d.y, d.z)
      if (!ray.intersectBox(box, this.entry)) continue
      mesh.userData.pickEntry = this.entry.distanceTo(ray.origin)
      near.push(mesh)
    }
    near.sort(byEntry)
    let best: SurfaceHit | null = null
    let reach = far
    for (const mesh of near) {
      if (mesh.userData.pickEntry > reach) break
      const at = mesh.position
      ray.origin.set(o.x - at.x, o.y - at.y, o.z - at.z)
      ray.direction.set(d.x, d.y, d.z)
      let bvh = this.bvhs.get(mesh.geometry)
      if (!bvh) {
        // indirect: the geometry's index stays as the GPU has it
        bvh = new MeshBVH(mesh.geometry, { indirect: true })
        this.bvhs.set(mesh.geometry, bvh)
      }
      const hit = bvh.raycastFirst(ray, FrontSide, 0, reach)
      if (!hit?.face) continue
      reach = hit.distance
      const n = hit.face.normal
      best = {
        t: hit.distance,
        point: { x: hit.point.x + at.x, y: hit.point.y + at.y, z: hit.point.z + at.z },
        normal: { x: n.x, y: n.y, z: n.z },
      }
    }
    near.length = 0
    return best
  }

  private readonly ray = new Ray()
  private readonly box = new Box3()
  private readonly entry = new Vector3()
  private readonly near: Mesh[] = []
  /** Each ground mesh's hierarchy for picking (gone with the geometry). */
  private readonly bvhs = new WeakMap<BufferGeometry, MeshBVH>()

  get pending(): number {
    return this.world.dirty.size + this.inFlight.size
  }

  setBorders(show: boolean): void {
    if (this.borders) {
      this.borders.removeFromParent()
      this.borders.geometry.dispose()
      this.borders = undefined
    }
    if (!show) return
    const box = new EdgesGeometry(new BoxGeometry(16, this.world.height, 16))
    const pos: number[] = []
    const src = box.getAttribute('position')
    for (const c of this.world.chunks) {
      for (let i = 0; i < src.count; i++) {
        pos.push(src.getX(i) + c.cx * 16 + 8, src.getY(i) + this.world.height / 2, src.getZ(i) + c.cz * 16 + 8)
      }
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
    this.borders = new LineSegments(geo, new LineBasicMaterial({ color: 0xffdd55, transparent: true, opacity: 0.5 }))
    this.group.add(this.borders)
  }

  stats(): { chunks: number; triangles: number } {
    let triangles = 0
    for (const m of this.meshes.values()) {
      for (const mesh of [m.opaque, m.transparent]) if (mesh) triangles += (mesh.geometry.index?.count ?? 0) / 3
    }
    return { chunks: this.meshes.size, triangles }
  }

  dispose(): void {
    this.reset()
    this.opaqueMaterial.dispose()
    this.transparentMaterial.dispose()
    this.roundMaterial.dispose()
    this.roundWaterMaterial.dispose()
    this.dissolveIn.dispose()
    this.dissolveOut.dispose()
    this.setBorders(false)
  }

  private replace(old: Mesh | undefined, buf: MeshBuffers, mat: Material, cx: number, cz: number): Mesh | undefined {
    if (old) {
      old.removeFromParent()
      old.geometry.dispose()
    }
    if (!buf.index.length) return undefined
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(buf.position, 3))
    geo.setAttribute('normal', new BufferAttribute(buf.normal, 3))
    if (buf.uv.length) geo.setAttribute('uv', new BufferAttribute(buf.uv, 2))
    if (buf.tile.length) geo.setAttribute('tile', new BufferAttribute(buf.tile, 4))
    if (buf.detail?.length) geo.setAttribute('detail', new BufferAttribute(buf.detail, 1))
    if (buf.wetness?.length) geo.setAttribute('wetness', new BufferAttribute(buf.wetness, 2))
    if (buf.color2?.length) geo.setAttribute('color2', new BufferAttribute(buf.color2, 3))
    if (buf.mat2?.length) geo.setAttribute('groundPair', new BufferAttribute(buf.mat2, 2))
    geo.setAttribute('color', new BufferAttribute(buf.color, 3))
    geo.setIndex(new BufferAttribute(buf.index, 1))
    geo.computeBoundingSphere()
    const mesh = new Mesh(geo, mat)
    mesh.position.set(this.world.originX + cx * 16, 0, this.world.originZ + cz * 16)
    mesh.visible = this.isVisible(cx, cz)
    mesh.frustumCulled = false // see cull()
    mesh.castShadow = mat === this.opaqueMaterial || mat === this.roundMaterial
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    this.group.add(mesh)
    return mesh
  }

  private disposeChunk(m: ChunkMeshes): void {
    this.endFade(m)
    for (const mesh of [m.opaque, m.transparent]) {
      if (!mesh) continue
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
  }
}

const noop = () => {}
const byEntry = (a: Mesh, b: Mesh) => a.userData.pickEntry - b.userData.pickEntry

function setDissolve(this: Mesh, _r: unknown, _s: unknown, _c: unknown, _g: unknown, material: Material): void {
  terrainUniforms.uDissolve.value = Math.min(1, (this.userData.fade as ChunkMeshes).progress ?? 1)
  // uniforms of a material are sent once per frame unless asked; each dissolving chunk has its own progress
  ;(material as Material & { uniformsNeedUpdate: boolean }).uniformsNeedUpdate = true
}

/**
 * Incremental top-k selection: picks up to `limit` nearest dirty chunk indices not currently in flight
 * in O(|dirty| * limit) time with zero intermediate array allocations.
 */
export function pickNearestChunks(
  dirty: Iterable<number>,
  inFlight: ReadonlySet<number>,
  limit: number,
  chunkCount: number,
  score: (ci: number) => number,
  outIdx: number[] = [],
  outScore: number[] = [],
): number {
  if (limit <= 0) return 0
  let count = 0
  for (const ci of dirty) {
    if (ci >= chunkCount || inFlight.has(ci)) continue
    const d = score(ci)
    if (count < limit) {
      let pos = count++
      while (pos > 0 && d < outScore[pos - 1]!) {
        outScore[pos] = outScore[pos - 1]!
        outIdx[pos] = outIdx[pos - 1]!
        pos--
      }
      outScore[pos] = d
      outIdx[pos] = ci
    } else if (d < outScore[limit - 1]!) {
      let pos = limit - 1
      while (pos > 0 && d < outScore[pos - 1]!) {
        outScore[pos] = outScore[pos - 1]!
        outIdx[pos] = outIdx[pos - 1]!
        pos--
      }
      outScore[pos] = d
      outIdx[pos] = ci
    }
  }
  return count
}

function distSq(world: VoxelWorld, ci: number, x: number, z: number): number {
  const c = world.chunks[ci]
  if (!c) return Infinity
  const dx = world.originX + c.cx * 16 + 8 - x
  const dz = world.originZ + c.cz * 16 + 8 - z
  return dx * dx + dz * dz
}
