/** What the picture shows, kept up with the camera and the island's blocks: `Sight` pointed every frame, and what is drawn by it. */
import { Matrix4, type Scene } from 'three'
import { KIND_OPAQUE } from '../world/mesher/mesher'
import type { VoxelWorld } from '../world/VoxelWorld'
import type { BlockAtlas } from './BlockAtlas'
import type { IsoCamera } from './IsoCamera'
import { CastSight, type ShadowSquare } from './CastSight'
import { LowGround } from './LowGround'
import { Scatters } from './Scatters'
import { Shown } from './shownIn'
import { Sight, type Roll, type SightCamera } from './Sight'

export class Sighting {
  readonly sight = new Sight()
  /** Whose shadows are wanted. */
  readonly cast = new CastSight(this.sight)
  readonly scatters: Scatters
  private readonly ground = new LowGround()
  private readonly matrix = new Matrix4()
  private readonly cam: SightCamera = { x: 0, y: 0, z: 0, fx: 0, fz: -1, tanW: 1, tanH: 1, matrix: this.matrix.elements, near: 0 }
  private readonly roll: Roll = { k: 0, x: 0, z: 0, dx: 0, dz: -1 }
  /** By block number: does it hide what is behind it? Worked out as the numbers are met. */
  private readonly solid: Array<boolean | undefined> = []
  private table = -1

  constructor(
    scene: Scene,
    private readonly atlas: BlockAtlas,
    private readonly isDeck: (blockId: string) => boolean,
  ) {
    this.scatters = new Scatters(scene)
  }

  /**
   * The camera is in place for this frame. `center`: what the world rolls round, by `curvature`; `world`: the island,
   * null where its ground is not what is shown (a room, or the hills are not to hide anything); `sunk`: how far under
   * its blocks' tops the ground may be drawn.
   */
  aim(iso: IsoCamera, center: { x: number; z: number }, curvature: number, world: VoxelWorld | null, sunk: number): void {
    const camera = iso.camera
    camera.updateMatrixWorld()
    this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const f = iso.forwardXZ()
    const c = this.cam
    c.x = camera.position.x
    c.y = camera.position.y
    c.z = camera.position.z
    c.fx = f.x
    c.fz = f.z
    c.tanH = Math.tan((camera.fov * Math.PI) / 360)
    c.tanW = c.tanH * camera.aspect
    c.near = camera.near
    const r = this.roll
    r.k = curvature
    r.x = center.x
    r.z = center.z
    r.dx = f.x
    r.dz = f.z
    if (world) {
      if (this.table !== this.atlas.tableVersion) {
        this.table = this.atlas.tableVersion
        this.solid.length = 0
        this.ground.reset()
      }
      this.palette = world.palette
      this.ground.sync(world, this.isSolid)
    }
    this.sight.aim(c, r, world ? this.low : null, this.ground.version, sunk)
  }

  /** Which drawings a ball belongs in (`Shown`). */
  readonly shownIn = (x: number, y: number, z: number, r: number): number => {
    const seen = this.sight.seen(x, y, z, r)
    const casts = this.cast.casts(x, y, z, r, seen)
    return seen ? (casts ? Shown.Both : Shown.Picture) : casts ? Shown.Shadow : Shown.Nowhere
  }

  /** Write what the plants show this frame. `rows`: the picture's height in pixels; `sun`: its shadow map's square (`shadows`: it is drawn). */
  show(rows: number, shadows: boolean, sun: ShadowSquare): void {
    this.cast.aim(shadows, sun)
    this.scatters.update(this.sight, this.cast, rows)
  }

  private palette: VoxelWorld['palette'] | null = null
  private readonly low = (x: number, z: number): number => this.ground.at(x, z)
  private readonly isSolid = (block: number): boolean =>
    (this.solid[block] ??= this.atlas.table.kind[block] === KIND_OPAQUE && !this.isDeck(this.palette!.id(block)))

  dispose(): void {
    this.scatters.dispose()
  }
}
