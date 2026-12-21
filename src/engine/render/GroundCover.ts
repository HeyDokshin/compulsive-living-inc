/**
 * What lies on the island's ground and is drawn by its shader: worn paths, snow (how deep, where it
 * was shovelled, where crowns shelter it) and puddles. The maps come from plugins (`render.ground.mask`).
 */
import type { SceneUniforms } from './SceneUniforms'
import { Color } from 'three'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'
import type { CoverMap } from './ground/fields'
import { GroundFields } from './GroundFields'
import { puddleAt } from './puddles'
import { snowBuries, snowLift, type SnowLook } from './snowCover'

export type { CoverMap }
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
  ) {
    this.fields = new GroundFields(uniforms.fields)
  }

  /** The maps, in one texture. */
  private fields: GroundFields
  /** Before a frame is drawn: maps written into since the last go to the texture. */
  flush(): void {
    this.fields.flush()
  }
  /** A map as the snow's own sums read it: with the island's corner (the island's, even while a room is shown). */
  private placed(map: CoverMap) {
    return { ...map, originX: this.island.world.originX, originZ: this.island.world.originZ }
  }
  private put(name: 'wear' | 'shelter' | 'snowGone', map: CoverMap | null): void {
    this.fields.set(name, map, this.island.world.originX, this.island.world.originZ)
  }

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

  private wearLook: WearLook = { block: 'core:dirt', on: [] }

  /** Worn ground on the island (see the plugin API's `render.ground.mask`); `on` are block ids. */
  setWear(map: CoverMap | null, look?: WearLook): void {
    if (look) this.wearLook = look
    this.put('wear', map)
    this.snowLook.trail = map && this.placed(map)
    this.snowGoneCount++
    if (map) this.refreshWearLook()
  }

  /** Snow shovelled off the island. */
  setSnowGone(map: CoverMap | null): void {
    this.put('snowGone', map)
    this.snowLook.gone = map && this.placed(map)
    this.snowGoneCount++
  }

  /** Ground the crowns shelter (the snow lies thinner there: what stands in it is looked at again). */
  setShelter(map: CoverMap | null): void {
    this.put('shelter', map)
    this.snowLook.shelter = map && this.placed(map)
    this.snowGoneCount++
  }

  snowGoneChanged(): void {
    this.fields.changed('snowGone')
    this.snowGoneCount++
  }

  shelterChanged(): void {
    this.fields.changed('shelter')
    this.snowGoneCount++
  }

  wearChanged(): void {
    this.fields.changed('wear')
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
    this.fields.dispose()
  }
}
