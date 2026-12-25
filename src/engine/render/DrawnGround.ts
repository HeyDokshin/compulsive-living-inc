/**
 * How high the ground is drawn above the blocks' tops, for what stands on it: the island's swells, small hills, bent
 * edges, snow, and the boards laid over it; on an islet (a place of its own under the open sky) the snow alone, as its land is drawn without the rest.
 */
import type { FootLanding } from '../models/footPlacement'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { ChunkRenderer } from './ChunkRenderer'
import type { GroundCover } from './GroundCover'
import type { IslandHills } from './IslandHills'

/** Snow thinner than this (blocks) takes no print. */
const PRINTS_FROM = 0.01

export interface DrawnGroundParts {
  island: Pick<ChunkRenderer, 'round'>
  hills: Pick<IslandHills, 'dirty' | 'version' | 'isFlat' | 'lift' | 'rise'>
  /** Rebuild the hills if they are out of date. */
  syncHills(): void
  cover: Pick<GroundCover, 'snowDepth' | 'puddle' | 'prints'>
  /** A block walked on that is drawn otherwise, by a plugin (a pier's deck). */
  isDeck(blockId: string): boolean
}

export class DrawnGround {
  /** The room or islet shown instead of the island, and whether it lies under the open sky. */
  private room: VoxelWorld | null = null
  private open = false

  constructor(private readonly o: DrawnGroundParts) {}

  /** What is shown now: the island (null), or a world of its own, under the sky or not. */
  show(room: VoxelWorld | null, outdoors: boolean): void {
    this.room = room
    this.open = outdoors
  }

  /** The snow on an islet's land (none in a closed room, nor on a pier's deck, which a plugin draws). */
  private snowAway(room: VoxelWorld, x: number, z: number): number {
    if (!this.open) return 0
    const depth = this.o.cover.snowDepth(x, z)
    if (depth <= 0) return 0
    const bx = Math.floor(x)
    const bz = Math.floor(z)
    const top = room.get(bx, room.surfaceY(bx, bz) - 1, bz)
    return top !== 0 && this.o.isDeck(room.palette.id(top)) ? 0 : depth
  }

  /** Is the island's own ground not drawn at (x, z): the blocks are flat, or a plugin draws it? */
  private bare(x: number, z: number): boolean {
    return !this.o.island.round || this.o.hills.isFlat(x, z)
  }

  /** The drawn ground over the blocks' tops at world (x, z), to one who walks there at height `y`; without it, to a thing on the column's own top. */
  lift(x: number, z: number, y?: number): number {
    if (this.room) return this.snowAway(this.room, x, z)
    const boards = this.o.hills.rise(x, z, y !== undefined)
    if (this.bare(x, z)) return boards
    if (this.o.hills.dirty) this.o.syncHills()
    return Math.max(boards, this.o.cover.snowDepth(x, z) + this.o.hills.lift(x, z, y))
  }

  /** Goes up when the island's hills come to lie differently. */
  get version(): number {
    if (this.o.hills.dirty) this.o.syncHills()
    return this.o.hills.version
  }

  /** How deep the snow lies at world (x, z) (blocks). */
  snowDepth(x: number, z: number): number {
    if (this.room) return this.snowAway(this.room, x, z)
    return this.bare(x, z) ? 0 : this.o.cover.snowDepth(x, z)
  }

  /** The same for the feet: in the snow they stand a little way down in it. */
  readonly stand = (x: number, z: number, y?: number): number => {
    const lift = this.lift(x, z, y)
    const snow = this.snowDepth(x, z)
    return snow > 0 ? lift - this.o.cover.prints.sink(snow) : lift
  }

  /** A foot comes down (see `FootLanding`): it leaves a print where snow lies. */
  readonly tread: FootLanding = (x, z, yaw, length, side) => {
    const snow = this.snowDepth(x, z)
    if (snow > PRINTS_FROM) this.o.cover.prints.press(x, z, yaw, length, side, snow)
  }

  /** How much rain water stands on flat ground at world (x, z) (0…1), as the ground's shader draws it; it runs off what a plugin draws. */
  puddle(x: number, z: number): number {
    return this.o.hills.isFlat(x, z) || this.snowDepth(x, z) > 0 ? 0 : this.o.cover.puddle(x, z)
  }
}
