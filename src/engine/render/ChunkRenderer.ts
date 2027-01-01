import { castAs, castWhole } from './depthKinds'
import type { SceneUniforms } from './SceneUniforms'
import { Shown } from './shownIn'
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  type DirectionalLight,
  EdgesGeometry,
  Frustum,
  Group,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  type MeshStandardMaterial,
  Sphere,
} from 'three'
import type { VoxelWorld } from '../world/VoxelWorld'
import { MesherStalled, type MesherPool } from '../world/mesher/MesherPool'
import type { MeshBuffers, TintParams } from '../world/mesher/mesher'
import { HILL_SLICE_PAD, sliceHillField, type HillField } from '../world/land/hills'
import { LAND_PAD, type LandParams } from '../world/land/landMesher'
import type { BlockAtlas } from './BlockAtlas'
import { createWaterMaterial } from './terrainMaterial'
import { plainFirst } from './ground/kinds'
import { addSnowAlone, LandMaterials, type LandStage } from './LandMaterials'
import { createVoxelMaterial } from './voxelMaterial'
import { letGoOnceUploaded } from './letGo'

interface ChunkMeshes {
  opaque?: Mesh
  transparent?: Mesh
}

export interface ChunkMaterials {
  readonly opaqueMaterial: MeshLambertMaterial
  readonly transparentMaterial: MeshLambertMaterial
  readonly land: LandMaterials
  readonly roundWaterMaterial: MeshStandardMaterial
}

/** Where the land comes among the solid things of a frame (they are 0; the see-through ones are drawn after all of them anyway). */
const LAND_ORDER = 1

/** Keeps one opaque + one transparent mesh per chunk in sync with the world, meshing in workers. */
export class ChunkRenderer {
  readonly group = new Group()
  readonly opaqueMaterial: MeshLambertMaterial
  readonly transparentMaterial: MeshLambertMaterial
  /** The rounded island's ground and water (style 'round'). */
  readonly land: LandMaterials
  readonly roundWaterMaterial: MeshStandardMaterial
  private readonly ownsMaterials: boolean
  /** Rounded island (no pixel textures) when set; blocks otherwise. Change → call reset(). */
  round: LandParams | null = null
  /** Smooth walkable small-hills field for the rounded island (null = disabled). */
  hills: HillField | null = null
  /** Per chunk: the level shelves under what stands on it or near (`world/land/shelf.ts`). */
  shelves: ReadonlyArray<Float32Array | undefined> = []
  aoCurve: [number, number, number, number] = [0.5, 0.68, 0.84, 1]
  /** See MeshInput.maxMerge. Change → call remeshAll(). */
  maxMerge = Infinity
  /** Lawn color patches (origin is filled per chunk). Change → call remeshAll(). */
  tint?: Omit<TintParams, 'origin'>
  private meshes = new Map<number, ChunkMeshes>()
  private inFlight = new Set<number>()
  private failures = new Map<number, number>()
  private epoch = 0
  private borders?: LineSegments
  /** Chunks meshed since start (debug stat). */
  meshedCount = 0
  private focus = { x: 0, z: 0 }
  /** Which chunks may be drawn (interiors hide the island and vice versa). */
  isVisible: (cx: number, cz: number) => boolean = () => true
  /** Can a ball show up in the picture? (set by the Renderer; knows about the curved world) */
  inView: (x: number, y: number, z: number, r: number) => boolean = () => true
  /** Which drawings a ball belongs in (`Shown`), by its own measure; null: both. */
  shownIn: ((x: number, y: number, z: number, r: number) => number) | null = null

  constructor(
    private uniforms: SceneUniforms,
    readonly world: VoxelWorld,
    private atlas: BlockAtlas,
    private pool: MesherPool,
    shared?: ChunkMaterials,
  ) {
    this.group.name = 'chunks'
    this.ownsMaterials = !shared
    this.opaqueMaterial = shared?.opaqueMaterial ?? createVoxelMaterial(this.uniforms, atlas.texture)
    this.transparentMaterial = shared?.transparentMaterial ?? createVoxelMaterial(this.uniforms, atlas.texture, { transparent: true, opacity: 0.78 })
    this.land = shared?.land ?? new LandMaterials(this.uniforms)
    if (!shared) this.group.add(this.land.rehearsal)
    this.roundWaterMaterial = shared?.roundWaterMaterial ?? createWaterMaterial(this.uniforms)
  }

  set waterOpacity(v: number) {
    this.transparentMaterial.opacity = v
    // the rounded water owns its alpha (by depth: `render.water`)
  }

  /** Materials for the current style. */
  get ground(): MeshLambertMaterial | MeshLambertMaterial[] {
    return this.round ? this.land.now : this.opaqueMaterial
  }

  get water(): MeshLambertMaterial | MeshStandardMaterial {
    return this.round ? this.roundWaterMaterial : this.transparentMaterial
  }

  /** Forget all meshes (world was recreated). */
  reset(): void {
    this.epoch++
    this.failures.clear()
    for (const m of this.meshes.values()) this.disposeChunk(m)
    this.meshes.clear()
    this.inFlight.clear()
    this.world.markAllDirty()
    if (this.borders) this.setBorders(true)
  }

  /** What the graphics card has of the ground is given back. */
  letGo(): void {
    for (const { opaque, transparent } of this.meshes.values()) for (const mesh of [opaque, transparent]) mesh?.geometry.dispose()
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
    const avail = this.pool.capacity - this.inFlight.size
    const free = this.pool.stats().workers === 0 ? Math.min(1, avail) : avail
    if (free <= 0) return
    const n = pickNearestChunks(world.dirty, this.inFlight, free, world.chunks.length, (ci) => distSq(world, ci, focusX, focusZ), this.picked, this.pickedDist)
    for (let i = 0; i < n; i++) {
      const ci = this.picked[i]!
      world.dirty.delete(ci)
      this.inFlight.add(ci)
      const epoch = this.epoch
      const tint = this.tint ? { ...this.tint, origin: [world.chunks[ci]!.cx * 16, world.chunks[ci]!.cz * 16] as [number, number] } : undefined
      const round = this.round
      // blocks of the neighbours the land reads (and that make them remesh when edited)
      const pad = round ? LAND_PAD : 1
      world.neighbourReach = pad
      const chunk = world.chunks[ci]!
      const hills = round && this.hills ? sliceHillField(this.hills, chunk.cx, chunk.cz, 16, 16, Math.max(pad + 1, HILL_SLICE_PAD)) : undefined
      const shelves = round ? this.shelves[ci] : undefined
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
                land: round,
                tint,
                origin: [chunk.cx * 16, chunk.cz * 16],
                ...(hills ? { hills } : {}),
                ...(shelves ? { shelves } : {}),
              }
            : {
                vol: world.paddedVolume(ci),
                sx: 16,
                sy: world.height,
                sz: 16,
                tint,
                aoCurve: this.aoCurve,
                maxMerge: this.maxMerge,
              },
          this.atlas.tableVersion,
          this.atlas.table,
        )
        .then((out) => {
          if (epoch !== this.epoch) return // reset() already forgot this job
          this.inFlight.delete(ci)
          const c = world.chunks[ci]!
          const meshes = this.meshes.get(ci) ?? {}
          meshes.opaque = this.replace(meshes.opaque, out.opaque, this.ground, c.cx, c.cz)
          meshes.transparent = this.replace(meshes.transparent, out.transparent, this.water, c.cx, c.cz)
          this.meshes.set(ci, meshes)
          this.failures.delete(ci)
          this.meshedCount++
          // Keep the pipeline full without waiting for the next frame (matters in background tabs).
          this.update()
        })
        .catch((e) => {
          if (epoch !== this.epoch) return
          this.inFlight.delete(ci)
          if (e instanceof MesherStalled) {
            // a slow machine, not a broken chunk: mesh it again on a fresh worker
            world.dirty.add(ci)
            console.warn('[chunks] meshing again after a slow worker was replaced')
            return
          }
          const failures = (this.failures.get(ci) ?? 0) + 1
          this.failures.set(ci, failures)
          if (failures < 3) world.dirty.add(ci)
          console.error('[chunks] meshing failed', e)
        })
    }
  }

  private readonly shadowFrustum = new Frustum()
  private readonly shadowProj = new Matrix4()
  private readonly chunkSphere = new Sphere()

  /** Every frame: show the chunks that are allowed and in the picture. */
  cull(): void {
    this.meshes.forEach(this.cullChunk)
  }

  // (a callback, not a loop over entries: those are made anew for every chunk and frame)
  private readonly cullChunk = (m: ChunkMeshes, ci: number): void => {
    const c = this.world.chunks[ci]
    if (!c) return
    const v = this.isVisible(c.cx, c.cz)
    if (m.opaque) this.show(m.opaque, v)
    if (m.transparent) this.show(m.transparent, v)
  }

  private show(mesh: Mesh, allowed: boolean): void {
    mesh.visible = allowed && this.meshInView(mesh)
    if (!mesh.visible) return
    const s = mesh.geometry.boundingSphere
    const at = mesh.position
    mesh.layers.mask = s && this.shownIn ? this.shownIn(at.x + s.center.x, at.y + s.center.y, at.z + s.center.z, s.radius) : Shown.Both
  }

  /** By the ball around what the mesh holds (the land, not the chunk's whole column of air over it). */
  private meshInView(mesh: Mesh): boolean {
    const s = mesh.geometry.boundingSphere
    return !s || this.inView(mesh.position.x + s.center.x, mesh.position.y + s.center.y, mesh.position.z + s.center.z, s.radius)
  }

  /** Every frame, once the light and the weather are set. */
  ready(stage: LandStage & { readonly sun: DirectionalLight }): void {
    this.land.choose(stage)
    this.cullShadows(stage.sun)
  }

  /**
   * Skip shadow-map submission for visible chunks completely outside the sun's orthographic shadow
   * frustum (`frustumCulled` is false on chunk meshes because of world curvature in the main pass).
   */
  cullShadows(sun: DirectionalLight): void {
    if (!sun.castShadow) return
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()
    sun.shadow.updateMatrices(sun)
    this.shadowProj.multiplyMatrices(sun.shadow.camera.projectionMatrix, sun.shadow.camera.matrixWorldInverse)
    this.shadowFrustum.setFromProjectionMatrix(this.shadowProj)
    this.meshes.forEach(this.cullShadow)
  }

  private readonly cullShadow = ({ opaque }: ChunkMeshes): void => {
    const ball = opaque?.geometry.boundingSphere
    if (!opaque?.visible || !ball) return
    this.chunkSphere.center.copy(ball.center).add(opaque.position)
    this.chunkSphere.radius = ball.radius
    opaque.castShadow = this.shadowFrustum.intersectsSphere(this.chunkSphere)
  }

  /** Cover the glide corridor even when a saved player is far from the title camera. */
  readyThrough(x: number, z: number): boolean {
    const { world, focus } = this
    const dx = x - focus.x,
      dz = z - focus.z
    const length = dx * dx + dz * dz
    return world.chunks.every(({ cx, cz }, i) => {
      if (this.meshes.has(i) || !this.isVisible(cx, cz)) return true
      const rx = world.originX + cx * 16 + 8 - focus.x,
        rz = world.originZ + cz * 16 + 8 - focus.z
      const k = length ? Math.max(0, Math.min(1, (rx * dx + rz * dz) / length)) : 0
      return Math.hypot(rx - dx * k, rz - dz * k) > 32
    })
  }

  /** Empty (all-air) chunks also get a record. Edits keep their last good mesh. */
  get terrainReady(): boolean {
    const { world } = this
    if (this.meshes.size === world.chunks.length) return true
    const half = world.height / 2
    // Include a chunk of runway around the visible footprint for camera motion.
    const radius = Math.hypot(8, half, 8) + 16
    return world.chunks.every(
      ({ cx, cz }, i) => this.meshes.has(i) || !this.isVisible(cx, cz) || !this.inView(world.originX + cx * 16 + 8, half, world.originZ + cz * 16 + 8, radius),
    )
  }

  recoverStalled(): void {
    this.pool.recoverStalled()
  }

  retryFailed(): void {
    for (const ci of this.failures.keys()) this.world.dirty.add(ci)
    this.failures.clear()
  }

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
    if (this.ownsMaterials) {
      this.opaqueMaterial.dispose()
      this.transparentMaterial.dispose()
      this.land.dispose()
      this.roundWaterMaterial.dispose()
    }
    this.setBorders(false)
  }

  private replace(old: Mesh | undefined, buf: MeshBuffers, mat: Material | Material[], cx: number, cz: number): Mesh | undefined {
    if (old) {
      old.removeFromParent()
      old.geometry.dispose()
    }
    if (!buf.index.length) return undefined
    const land = mat === this.land.now
    const geo = new BufferGeometry()
    if (land) {
      const plain = plainFirst(buf)
      if (plain) geo.addGroup(0, plain, 0)
      if (plain < buf.index.length) geo.addGroup(plain, buf.index.length - plain, 1)
      addSnowAlone(geo)
    }
    geo.setAttribute('position', new BufferAttribute(buf.position, 3))
    geo.setAttribute('normal', new BufferAttribute(buf.normal, 3))
    if (buf.uv.length) geo.setAttribute('uv', new BufferAttribute(buf.uv, 2))
    if (buf.tile.length) geo.setAttribute('tile', new BufferAttribute(buf.tile, 4))
    if (buf.detail?.length) geo.setAttribute('detail', new BufferAttribute(buf.detail, 1))
    if (buf.wetness?.length) geo.setAttribute('wetness', new BufferAttribute(buf.wetness, 2))
    if (buf.color2?.length) geo.setAttribute('color2', new BufferAttribute(buf.color2, 3))
    if (buf.bank?.length) geo.setAttribute('bank', new BufferAttribute(buf.bank, 1))
    if (buf.mat2?.length) geo.setAttribute('groundPair', new BufferAttribute(buf.mat2, 2))
    geo.setAttribute('color', new BufferAttribute(buf.color, 3))
    geo.setIndex(new BufferAttribute(buf.index, 1))
    geo.computeBoundingSphere()
    // where the water lies is read later, whenever Ultra looks whether any is in view (see WaterOptics)
    const read = mat === this.water ? [geo.index!, geo.getAttribute('position')] : []
    for (const a of [geo.index!, ...Object.values(geo.attributes)]) if (!read.includes(a)) letGoOnceUploaded(a as BufferAttribute)
    const mesh = new Mesh(geo, mat)
    mesh.position.set(this.world.originX + cx * 16, 0, this.world.originZ + cz * 16)
    mesh.visible = this.isVisible(cx, cz)
    mesh.frustumCulled = false // see cull()
    mesh.castShadow = land || mat === this.opaqueMaterial
    // the land is drawn after everything else that is solid: what stands on it hides it, and its pixels are the dearest of the frame
    if (mesh.castShadow) {
      mesh.renderOrder = LAND_ORDER
      castAs(mesh, 'land')
    }
    if (geo.groups.length > 1) castWhole(mesh)
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    mesh.updateMatrix()
    this.group.add(mesh)
    return mesh
  }

  private disposeChunk(m: ChunkMeshes): void {
    for (const mesh of [m.opaque, m.transparent]) {
      if (!mesh) continue
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
  }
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

/** Keep a loading cover up until a complete view has actually been drawn.
 * The timeout measures lack of meshing progress, not the duration of the transition. */
export async function waitForTerrain(
  chunks: Pick<ChunkRenderer, 'terrainReady' | 'retryFailed' | 'recoverStalled' | 'meshedCount' | 'pending'>,
  maxWait: number,
  pathReady: () => boolean = () => true,
  /** False: nobody waits for it any more, and neither does this. */
  wanted: () => boolean = () => true,
): Promise<boolean> {
  const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve))
  chunks.retryFailed()
  let since = await frame()
  let previous = since
  let longest = 0
  let progress = chunks.meshedCount
  let stalledFrames = 0
  let recovered = false
  let ready = false
  for (;;) {
    const now = await frame()
    if (!wanted()) return false
    // A shader compile can occupy almost the whole interval. Worker messages
    // cannot be handled while the main thread is busy. Discount only the single
    // longest frame so sustained slow frames still trigger bounded recovery.
    longest = Math.max(longest, now - previous)
    previous = now
    const complete = chunks.terrainReady && pathReady()
    if (ready && complete) return true
    ready = complete
    // One long shader compile or a backgrounded tab isn't a dead worker.
    if (complete || progress !== chunks.meshedCount || document.hidden) {
      stalledFrames = 0
      progress = chunks.meshedCount
      longest = 0
      since = now
    } else if (++stalledFrames >= 4 && now - since - longest > maxWait * 1000) {
      if (recovered || !chunks.pending) return false
      recovered = true
      chunks.recoverStalled()
      stalledFrames = 0
      longest = 0
      since = now
    }
  }
}
