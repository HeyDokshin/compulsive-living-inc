/**
 * Things standing still by the thousand (grass, flowers, bushes): given once with their places, and every frame only
 * those in the picture are drawn (`Sight`: the lens and the hills), in one draw a model however far they are spread —
 * two where a model has a light copy, chosen for each by how big it looks. What casts shadows casts them by the
 * light copy, those just outside the picture too.
 */
import { DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, type BufferGeometry, type Material, type Scene } from 'three'
import type { CastSight } from './CastSight'
import type { Sight } from './Sight'
import { castAs } from './depthKinds'
import { Shown } from './shownIn'

export interface ScatterOptions {
  geometry: BufferGeometry
  /** Its light copy: drawn where a block takes fewer than `full` pixels of the picture, and for its shadow. */
  far?: BufferGeometry
  full?: number
  material: Material
  /** Where each stands: 16 numbers (a matrix, column by column), and 3 for the shader (the instance colour). Kept, not copied. */
  matrices: Float32Array
  tints: Float32Array
  /** They cast shadows. */
  casts?: boolean
}

/** Things handed to the engine to draw. */
export interface Scatter {
  readonly count: number
  /** 1: left out for now (the snow lies over it). Write, then call `changed`. */
  readonly hidden: Uint8Array
  changed(): void
  visible: boolean
  /** How many are drawn now. */
  readonly drawn: number
  /** Take them out of the scene (the geometry and the material stay the giver's). */
  dispose(): void
}

/** The side of the squares they are sorted by (blocks): a square out of sight is passed over whole. */
const CELL = 8
/** A mesh starts with room for this many, and doubles. */
const ROOM = 64

/** What of an attribute goes to the GPU: three drops it from the list with each upload, so it is put back, not made anew. */
interface Range {
  start: number
  count: number
}

function upload(a: InstancedBufferAttribute, range: Range, n: number): void {
  range.count = n * a.itemSize
  a.updateRanges.length = 0
  a.updateRanges.push(range)
  a.needsUpdate = true
}

/** An instanced mesh written from the front every time what it shows changes. */
class Drawn {
  mesh: InstancedMesh
  n = 0
  private readonly places: Range = { start: 0, count: 0 }
  private readonly tints: Range = { start: 0, count: 0 }

  constructor(
    private scene: Scene,
    private geometry: BufferGeometry,
    private material: Material,
    private setup?: (mesh: InstancedMesh) => void,
  ) {
    this.mesh = this.make(ROOM)
  }

  private make(room: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, room)
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(room * 3), 3)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.instanceColor.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.receiveShadow = true
    mesh.visible = false
    this.setup?.(mesh)
    this.scene.add(mesh)
    return mesh
  }

  push(matrices: Float32Array, tints: Float32Array, i: number): void {
    if (this.n >= this.mesh.instanceMatrix.count) this.grow()
    const m = this.mesh.instanceMatrix.array
    const c = this.mesh.instanceColor!.array
    const to = this.n * 16
    const from = i * 16
    for (let j = 0; j < 16; j++) m[to + j] = matrices[from + j]!
    c[this.n * 3] = tints[i * 3]!
    c[this.n * 3 + 1] = tints[i * 3 + 1]!
    c[this.n * 3 + 2] = tints[i * 3 + 2]!
    this.n++
  }

  private grow(): void {
    const old = this.mesh
    this.mesh = this.make(old.instanceMatrix.count * 2)
    this.mesh.instanceMatrix.array.set(old.instanceMatrix.array)
    this.mesh.instanceColor!.array.set(old.instanceColor!.array)
    old.removeFromParent()
    old.dispose()
  }

  /** What was pushed is what is drawn. */
  done(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (!this.n) return
    upload(this.mesh.instanceMatrix, this.places, this.n)
    upload(this.mesh.instanceColor!, this.tints, this.n)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }
}

/** A square of ground with things on it: `from`…`to` in the order they are looked through, and the ball round them. */
interface Cell {
  from: number
  to: number
  x: number
  y: number
  z: number
  r: number
}

class Field implements Scatter {
  readonly count: number
  readonly hidden: Uint8Array
  visible = true
  private readonly near: Drawn
  private readonly far: Drawn | null
  private readonly shade: Drawn | null
  private readonly cells: Cell[] = []
  private readonly order: Uint32Array
  /** The ball round each: x, y, z, radius. */
  private readonly balls: Float32Array
  /** 1: drawn by its light copy last time. */
  private readonly light: Uint8Array
  private stale = true
  private shown = -1

  constructor(
    scene: Scene,
    private readonly o: ScatterOptions,
    private readonly gone: (f: Field) => void,
  ) {
    this.count = o.matrices.length / 16
    this.hidden = new Uint8Array(this.count)
    this.light = new Uint8Array(this.count)
    this.order = new Uint32Array(this.count)
    this.balls = new Float32Array(this.count * 4)
    this.near = new Drawn(scene, o.geometry, o.material)
    this.far = o.far ? new Drawn(scene, o.far, o.material) : null
    this.shade = o.casts
      ? new Drawn(scene, o.far ?? o.geometry, o.material, (mesh) => {
          mesh.castShadow = true
          castAs(mesh, 'tinted')
          mesh.layers.mask = Shown.Shadow
        })
      : null
    this.sort()
  }

  private sort(): void {
    const { matrices: m, geometry } = this.o
    if (!geometry.boundingSphere) geometry.computeBoundingSphere()
    const { center, radius } = geometry.boundingSphere!
    const byCell = new Map<number, number[]>()
    for (let i = 0; i < this.count; i++) {
      const p = i * 16
      const scale = Math.max(Math.hypot(m[p]!, m[p + 1]!, m[p + 2]!), Math.hypot(m[p + 4]!, m[p + 5]!, m[p + 6]!), Math.hypot(m[p + 8]!, m[p + 9]!, m[p + 10]!))
      const b = i * 4
      for (let a = 0; a < 3; a++) this.balls[b + a] = m[p + a]! * center.x + m[p + 4 + a]! * center.y + m[p + 8 + a]! * center.z + m[p + 12 + a]!
      this.balls[b + 3] = radius * scale
      const key = Math.floor(m[p + 12]! / CELL) + 4096 * Math.floor(m[p + 14]! / CELL)
      const list = byCell.get(key)
      if (list) list.push(i)
      else byCell.set(key, [i])
    }
    let at = 0
    for (const list of byCell.values()) {
      const cell: Cell = { from: at, to: at + list.length, x: 0, y: 0, z: 0, r: 0 }
      for (const i of list) {
        this.order[at++] = i
        cell.x += this.balls[i * 4]! / list.length
        cell.y += this.balls[i * 4 + 1]! / list.length
        cell.z += this.balls[i * 4 + 2]! / list.length
      }
      for (const i of list) {
        const b = i * 4
        cell.r = Math.max(cell.r, Math.hypot(this.balls[b]! - cell.x, this.balls[b + 1]! - cell.y, this.balls[b + 2]! - cell.z) + this.balls[b + 3]!)
      }
      this.cells.push(cell)
    }
  }

  changed(): void {
    this.stale = true
  }

  get drawn(): number {
    return this.visible ? this.near.n + (this.far?.n ?? 0) : 0
  }

  /** Choose what is drawn, if it may have changed. */
  update(sight: Sight, cast: CastSight, rows: number, version: number): void {
    if (!this.visible) {
      if (this.shown !== -2) {
        this.shown = -2
        this.near.mesh.visible = false
        if (this.far) this.far.mesh.visible = false
        if (this.shade) this.shade.mesh.visible = false
      }
      return
    }
    if (this.shown === version && !this.stale) return
    this.shown = version
    this.stale = false
    this.near.n = 0
    if (this.far) this.far.n = 0
    if (this.shade) this.shade.n = 0
    const { matrices, tints } = this.o
    const balls = this.balls
    for (const cell of this.cells) {
      const inside = sight.seen(cell.x, cell.y, cell.z, cell.r)
      const shades = this.shade !== null && cast.casts(cell.x, cell.y, cell.z, cell.r, inside)
      if (!inside && !shades) continue
      for (let k = cell.from; k < cell.to; k++) {
        const i = this.order[k]!
        if (this.hidden[i]) continue
        const b = i * 4
        const seen = inside && sight.seenAt(balls, b)
        if (seen) {
          let drawn = this.near
          if (this.far) {
            const light = rows / sight.spanAt(balls, b) < (this.o.full ?? 0) * (this.light[i] ? 1 + KEEP : 1 - KEEP)
            this.light[i] = light ? 1 : 0
            if (light) drawn = this.far
          }
          drawn.push(matrices, tints, i)
        }
        if (shades && cast.casts(balls[b]!, balls[b + 1]!, balls[b + 2]!, balls[b + 3]!, seen)) this.shade!.push(matrices, tints, i)
      }
    }
    this.near.done()
    this.far?.done()
    this.shade?.done()
  }

  dispose(): void {
    this.near.dispose()
    this.far?.dispose()
    this.shade?.dispose()
    this.gone(this)
  }
}

/** A thing keeps the copy it is drawn by until it looks this much (a share) bigger or smaller than the line. */
const KEEP = 0.06
export class Scatters {
  private readonly fields = new Set<Field>()
  private version = 0
  private seen = -1
  private cast = -1
  private rows = 0

  constructor(private scene: Scene) {}

  add(o: ScatterOptions): Scatter {
    const field = new Field(this.scene, o, (f) => void this.fields.delete(f))
    this.fields.add(field)
    return field
  }

  /** Every frame, the camera in place: `rows` — the picture's height in pixels. */
  update(sight: Sight, cast: CastSight, rows: number): void {
    if (this.seen !== sight.version || this.cast !== cast.version || this.rows !== rows) {
      this.seen = sight.version
      this.cast = cast.version
      this.rows = rows
      this.version++
    }
    for (const f of this.fields) f.update(sight, cast, rows, this.version)
  }

  dispose(): void {
    for (const f of [...this.fields]) f.dispose()
  }
}
