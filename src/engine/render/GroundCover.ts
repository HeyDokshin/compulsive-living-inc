/**
 * What lies on the island's ground and is drawn by its shader: worn paths, snow (how deep, where it
 * was shovelled, where crowns shelter it) and puddles. What changes it from place to place is layers plugins
 * bring (`render.ground.layer`): the cover knows none of them by name.
 */
import type { SceneUniforms } from './SceneUniforms'
import { Color } from 'three'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { ChunkRenderer } from './ChunkRenderer'
import { CHANNELS, type CoverMap } from './ground/fields'
import { GroundFields } from './GroundFields'
import { puddleAt } from './puddles'
import { tintShade } from '../world/mesher/mesher'
import { SnowPrints } from './SnowPrints'
import { snowBuries, snowLift, type SnowLayer, type SnowLook } from './snowCover'

export type { CoverMap }
export interface WearLook {
  block: string
  on: string[]
  color?: string
}
/** A layer of the island's ground: a map and what it does where it lies (see the plugin API's `render.ground.layer`). */
export interface GroundLayer {
  map: CoverMap
  /** Drawn as this block on these blocks (ids), in this colour. One layer at a time is. */
  paint?: WearLook
  /** How much thinner the snow lies on it (0…1). */
  snowThin?: number
  /** The snow is cleared off it. */
  snowClear?: boolean
  /** Rain does not reach it. */
  dry?: boolean
  /** Plants do not root on it. */
  bare?: boolean
  /** Fallen leaves gather on it. */
  litter?: boolean
  /** It changes a little at a time: what stands in the snow is not looked at again each time. */
  gradual?: boolean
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
    this.prints = new SnowPrints(uniforms)
  }

  /** The prints of feet in the snow. */
  readonly prints: SnowPrints
  /** The maps, in one texture. */
  private fields: GroundFields
  /** Before a frame is drawn: maps written into since the last go to the texture. */
  flush(): void {
    this.fields.flush()
  }
  private layers = new Map<string, { channel: number; layer: GroundLayer }>()
  private snowLayers: SnowLayer[] = []

  /** A layer of the island's ground by its id: put, replaced, or (null) taken away. */
  setLayer(id: string, layer: GroundLayer | null): void {
    const had = this.layers.get(id)
    const world = this.island.world
    if (!layer) {
      if (!had) return
      this.fields.set(had.channel, null, world.originX, world.originZ)
      this.layers.delete(id)
    } else {
      this.dropOldSize(id, layer.map)
      let channel = had?.channel
      if (channel === undefined) {
        const taken = new Set([...this.layers.values()].map((l) => l.channel))
        for (let c = 0; c < CHANNELS && channel === undefined; c++) if (!taken.has(c)) channel = c
        if (channel === undefined) throw new Error(`Ground layer "${id}": there is room for ${CHANNELS} (${[...this.layers.keys()].join(', ')})`)
      }
      if (layer.paint)
        for (const [other, l] of this.layers)
          if (other !== id && l.layer.paint) throw new Error(`Ground layer "${id}": "${other}" is drawn as a block already, and only one layer can be`)
      this.fields.set(channel, layer.map, world.originX, world.originZ, id)
      this.layers.set(id, { channel, layer })
      if (layer.paint) this.wearLook = layer.paint
    }
    this.applyLayers()
    this.snowGoneCount++
  }

  /**
   * The island is of another size now, and this is the first map of it: the others' are of the old one. They make way,
   * and whoever brought them brings theirs anew (on `world:generated`, or at the next look).
   */
  private dropOldSize(id: string, map: CoverMap): void {
    const world = this.island.world
    if (map.sizeX !== world.sizeX || map.sizeZ !== world.sizeZ) return
    for (const [other, l] of this.layers) {
      if (other === id || (l.layer.map.sizeX === map.sizeX && l.layer.map.sizeZ === map.sizeZ)) continue
      this.fields.set(l.channel, null, world.originX, world.originZ)
      this.layers.delete(other)
    }
  }

  /** The layer's map was written into. */
  layerChanged(id: string): void {
    const l = this.layers.get(id)
    if (!l) return
    this.fields.changed(l.channel)
    if (!l.layer.gradual && (l.layer.snowClear || (l.layer.snowThin ?? 0) > 0)) this.snowGoneCount++
  }

  /** What each channel does, for the shaders and for the snow's own sums. */
  private applyLayers(): void {
    const u = this.uniforms.fields
    const world = this.island.world
    for (const v of [u.uFieldsThin, u.uFieldsClear, u.uFieldsDry, u.uFieldsBare, u.uFieldsLitter, u.uFieldsPaint]) v.value.fill(0)
    this.snowLayers.length = 0
    let painted = false
    for (const { channel, layer } of this.layers.values()) {
      const thin = Math.max(0, Math.min(1, layer.snowThin ?? 0))
      u.uFieldsThin.value[channel] = thin
      u.uFieldsClear.value[channel] = layer.snowClear ? 1 : 0
      u.uFieldsDry.value[channel] = layer.dry ? 1 : 0
      u.uFieldsBare.value[channel] = layer.bare ? 1 : 0
      u.uFieldsLitter.value[channel] = layer.litter ? 1 : 0
      u.uFieldsPaint.value[channel] = layer.paint ? 1 : 0
      painted ||= !!layer.paint
      // (the island's corner, even while a room is shown)
      if (thin > 0 || layer.snowClear)
        this.snowLayers.push({ map: { ...layer.map, originX: world.originX, originZ: world.originZ }, thin, clear: !!layer.snowClear })
    }
    this.snowLook.layers = this.snowLayers
    if (painted) this.refreshWearLook()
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

  /** Which way the lawn's soft patches of colour lean at world (x, z): 0 the sunny ones … 1 the shady. */
  lawnShade(x: number, z: number): number {
    const t = this.island.tint
    return t ? tintShade(t, x, z) : 0
  }

  /** The colour a block's top is drawn there, the season's in it (linear, into `out`); black for a block that is not. */
  lawnColor(block: string, shade: number, out: Color): Color {
    const table = this.atlas.table
    const num = this.palette.peek(block)
    if (num === undefined || !table.topColor || num * 3 + 2 >= table.topColor.length) return out.setRGB(0, 0, 0)
    const season = this.uniforms.terrain.uLawnTint.value
    const t = table.tint?.[num] ? this.island.tint : undefined
    const at = (i: 0 | 1 | 2) => {
      const patch = t ? 1 + (t.a[i] + (t.b[i] - t.a[i]) * shade - 1) * t.strength : 1
      return table.topColor![num * 3 + i]! * patch * season[i]
    }
    return out.setRGB(at(0), at(1), at(2))
  }

  private wearLook: WearLook = { block: 'core:dirt', on: [] }

  /** What the layer drawn as a block looks like and where it can show: from the atlas (detail slots, block colours). */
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
    this.prints.dispose()
  }
}
