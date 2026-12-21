/**
 * What lies on the island's ground and is drawn by its shader: worn paths, snow (how deep, where it
 * was shovelled, where crowns shelter it) and puddles. The maps come from plugins (`render.setWear`…).
 */
import type { SceneUniforms } from './SceneUniforms'
import { Color, DataTexture, LinearFilter, RedFormat } from 'three'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'
import { puddleAt } from './puddles'
import { snowBuries, snowLift, type SnowLook } from './snowCover'

export interface CoverMap {
  sizeX: number
  sizeZ: number
  data: Uint8Array
}
export interface WearLook {
  block: string
  on: string[]
  color?: string
}

/**
 * Mark in `mask` the detail slots of the blocks `ids`, and of each one's patches (clover, dry grass…):
 * `variants` holds per slot the first variant slot and how many there are.
 */
export function markSlots(
  mask: { length: number; [i: number]: number },
  ids: Iterable<string>,
  peek: (id: string) => number | undefined,
  detailTop: ArrayLike<number> | undefined,
  variants: ArrayLike<number>,
): void {
  for (const id of ids) {
    const b = peek(id)
    const slot = b !== undefined && detailTop && b < detailTop.length ? detailTop[b]! : -1
    if (slot < 0 || slot >= mask.length) continue
    mask[slot] = 1
    const first = variants[slot * 2] ?? 0
    const count = variants[slot * 2 + 1] ?? 0
    for (let k = 0; k < count; k++) if (first + k < mask.length) mask[first + k] = 1
  }
}

export class GroundCover {
  private snowLook: SnowLook = { snow: 0, depth: 0, edge: 0.05 }
  private snowGoneCount = 0
  private snowSeen = { snow: -1, edge: -1, gone: -1 }
  private snowCount = 0
  /** Goes up when the snow lies differently than it did (more of it, less, or shovelled). */
  get snowVersion(): number {
    const seen = this.snowSeen
    const snow = this.uniforms.terrain.uSnow.value
    const edge = this.uniforms.terrain.uSnowEdge.value
    if (seen.snow !== snow || seen.edge !== edge || seen.gone !== this.snowGoneCount) {
      seen.snow = snow
      seen.edge = edge
      seen.gone = this.snowGoneCount
      this.snowCount++
    }
    return this.snowCount
  }

  constructor(
    private uniforms: SceneUniforms,
    private island: ChunkRenderer,
    private atlas: BlockAtlas,
    private palette: VoxelWorld['palette'],
  ) {}

  /** How deep the snow lies at world (x, z) of the island (blocks). */
  snowDepth(x: number, z: number): number {
    const s = this.snowLook
    s.snow = this.uniforms.terrain.uSnow.value
    s.depth = this.uniforms.terrain.uSnowDepth.value
    s.edge = this.uniforms.terrain.uSnowEdge.value
    return snowLift(x, z, s)
  }
  /** Is a plant at world (x, z) wholly under the snow (see `snowBuries`)? */
  snowBuries(x: number, z: number): boolean {
    const s = this.snowLook
    s.snow = this.uniforms.terrain.uSnow.value
    s.edge = this.uniforms.terrain.uSnowEdge.value
    return snowBuries(x, z, s)
  }
  /** How much rain water stands on flat, snowless ground at world (x, z) (0…1), as the ground's shader draws it. */
  puddle(x: number, z: number): number {
    return puddleAt(x, z, this.uniforms.terrain.uWetness.value, this.uniforms.terrain.uPuddles.value, this.soaksAt(x, z))
  }
  /** How much of the rain the block on top at (x, z) drinks up. */
  private soaksAt(x: number, z: number): number {
    const w = this.island.world
    const bx = Math.floor(x)
    const bz = Math.floor(z)
    return this.atlas.table.soaks?.[w.get(bx, w.surfaceY(bx, bz) - 1, bz)] ?? 0
  }

  /** How thin the snow lies on worn paths and under crowns (config). */
  setSnowLook(trail: number, shelter: number): void {
    if (this.uniforms.snow.uSnowTrail.value !== trail) this.snowGoneCount++
    this.uniforms.snow.uSnowTrail.value = this.snowLook.thin = trail
    if (this.uniforms.snow.uSnowShelter.value !== shelter) this.snowGoneCount++
    this.uniforms.snow.uSnowShelter.value = this.snowLook.sheltered = shelter
  }

  private wearTexture: DataTexture | null = null
  private wearLook: WearLook = { block: 'core:dirt', on: [] }

  /** Worn ground on the island (see the plugin API's `render.setWear`); `on` are block ids. */
  setWear(map: CoverMap | null, look?: WearLook): void {
    const u = this.uniforms.terrain
    if (look) this.wearLook = look
    if (!map) {
      this.wearTexture?.dispose()
      this.wearTexture = null
      u.uWear.value = null
      u.uWearOn.value = 0
      this.snowLook.trail = null
      this.snowGoneCount++
      return
    }
    const t = this.wearTexture
    if (!t || t.image.data !== map.data || t.image.width !== map.sizeX || t.image.height !== map.sizeZ) {
      t?.dispose()
      const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
      tex.magFilter = LinearFilter
      tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      this.wearTexture = tex
      u.uWear.value = tex
    }
    // the island's, even while a room is shown
    u.uWearOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uWearSize.value = [map.sizeX, map.sizeZ]
    u.uWearOn.value = 1
    this.snowLook.trail = { ...map, originX: this.island.world.originX, originZ: this.island.world.originZ }
    this.snowGoneCount++
    this.refreshWearLook()
  }

  private snowGoneTexture: DataTexture | null = null

  /** Snow shovelled off the island (see the plugin API's `render.setSnowGone`). */
  setSnowGone(map: CoverMap | null): void {
    const u = this.uniforms.snow
    this.snowGoneCount++
    this.snowGoneTexture?.dispose()
    this.snowGoneTexture = null
    u.uSnowGoneOn.value = map ? 1 : 0
    this.snowLook.gone = null
    u.uSnowGone.value = null
    if (!map) return
    const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
    tex.magFilter = tex.minFilter = LinearFilter
    tex.unpackAlignment = 1
    tex.needsUpdate = true
    this.snowGoneTexture = tex
    u.uSnowGone.value = tex
    const { originX, originZ } = this.island.world
    u.uSnowGoneOrigin.value = [originX, originZ]
    u.uSnowGoneSize.value = [map.sizeX, map.sizeZ]
    this.snowLook.gone = { ...map, originX, originZ }
  }

  snowGoneChanged(): void {
    this.snowGoneCount++
    if (this.snowGoneTexture) this.snowGoneTexture.needsUpdate = true
  }

  private shelterTexture: DataTexture | null = null

  /** Ground the crowns shelter (see the plugin API's `render.setShelter`). */
  setShelter(map: CoverMap | null): void {
    const u = this.uniforms.terrain
    const t = this.shelterTexture
    if (!map) {
      t?.dispose()
      this.shelterTexture = null
      u.uShelterMap.value = null
      u.uShelterOn.value = 0
      this.snowLook.shelter = null
      this.snowGoneCount++
      return
    }
    if (!t || t.image.data !== map.data || t.image.width !== map.sizeX || t.image.height !== map.sizeZ) {
      t?.dispose()
      const tex = new DataTexture(map.data, map.sizeX, map.sizeZ, RedFormat)
      tex.magFilter = LinearFilter
      tex.minFilter = LinearFilter
      tex.unpackAlignment = 1
      tex.needsUpdate = true
      this.shelterTexture = tex
      u.uShelterMap.value = tex
    }
    // the island's, even while a room is shown
    u.uShelterOrigin.value = [this.island.world.originX, this.island.world.originZ]
    u.uShelterSize.value = [map.sizeX, map.sizeZ]
    u.uShelterOn.value = 1
    // (the snow lies thinner there: what stands in it is looked at again)
    this.snowLook.shelter = { ...map, originX: this.island.world.originX, originZ: this.island.world.originZ }
    this.snowGoneCount++
  }

  shelterChanged(): void {
    if (this.shelterTexture) this.shelterTexture.needsUpdate = true
    this.snowGoneCount++
  }

  wearChanged(): void {
    if (this.wearTexture) this.wearTexture.needsUpdate = true
  }

  /** What worn ground looks like and where it can show: from the atlas (detail slots, block colours). */
  refreshWearLook(): void {
    const u = this.uniforms.terrain
    const table = this.atlas.table
    const variants = this.atlas.detail.variants
    const peek = (id: string) => this.palette.peek(id)
    const mask = u.uWearMask.value
    mask.fill(0)
    const num = this.palette.peek(this.wearLook.block)
    if (num !== undefined && table.topColor && num * 3 + 2 < table.topColor.length) {
      u.uWearColor.value = [table.topColor[num * 3]!, table.topColor[num * 3 + 1]!, table.topColor[num * 3 + 2]!]
      u.uWearSlot.value = table.detailTop?.[num] ?? -1
      if (this.wearLook.color) u.uWearColor.value = new Color(this.wearLook.color).toArray() as [number, number, number]
    }
    // the material's patches (clover, dry grass…) wear too
    markSlots(mask, this.wearLook.on, peek, table.detailTop, variants)
    // fallen leaves/petals gather on grass and soil, never as confetti across sand beaches or stone
    const litterMask = u.uLitterMask.value
    litterMask.fill(0)
    markSlots(litterMask, new Set([...this.wearLook.on, 'core:grass', 'core:dirt']), peek, table.detailTop, variants)
  }

  dispose(): void {
    this.wearTexture?.dispose()
    this.wearTexture = null
    this.shelterTexture?.dispose()
    this.shelterTexture = null
    this.snowGoneTexture?.dispose()
    this.snowGoneTexture = null
  }
}
