/** The weeds (entities of the weeds plugin), drawn with the rest of the lawn: handed to the engine again when one comes up or is pulled. */
import type { PluginApi } from '@sdk'

type Three = PluginApi['render']['three']
type Geometry = NonNullable<ConstructorParameters<Three['Mesh']>[0]>
type Plants = ReturnType<PluginApi['render']['scatter']>

/** One way a plant looks. */
export interface Look {
  geo: Geometry
  /** Its light copy, drawn where the camera is not near. */
  far?: Geometry
  mat: InstanceType<Three['Material']>
}

export class Weeds {
  private plants: Plants[] = []
  private dirty = true
  private standing

  constructor(
    private api: PluginApi,
    /** Hands plants of one look to the engine (`at`: matrices, `tints`: for the shader). */
    private show: (look: Look, at: Float32Array, tints: Float32Array, casts: boolean) => Plants,
  ) {
    this.standing = api.entities.query('weed', 'transform')
    this.standing.onAdded(() => this.again())
    this.standing.onRemoved(() => this.again())
  }

  /** Make them anew at the next frame. */
  again(): void {
    this.dirty = true
  }

  /** As they are now, if anything changed (a few times a day). */
  update(looks: () => readonly Look[]): void {
    if (!this.dirty) return
    this.dirty = false
    this.clear()
    const variants = this.standing.size ? looks() : []
    if (!variants.length) return
    const T = this.api.render.three
    const { ground } = this.api.render
    const at = variants.map((): number[] => [])
    const tints = variants.map((): number[] => [])
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3(1, 1, 1)
    for (const e of this.standing) {
      const t = e.transform
      q.setFromAxisAngle(up, t.rotY)
      const r = Math.abs((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1)
      const v = Math.min(variants.length - 1, Math.floor(r * variants.length))
      mat.compose(p.set(t.x, t.y + ground.lift(t.x, t.z) - ground.snowDepth(t.x, t.z), t.z), q, s).toArray(at[v]!, at[v]!.length)
      tints[v]!.push(0.3 + r * 0.4, r, 0)
    }
    variants.forEach((look, v) => {
      if (at[v]!.length) this.plants.push(this.show(look, new Float32Array(at[v]!), new Float32Array(tints[v]!), true))
    })
  }

  setVisible(v: boolean): void {
    for (const p of this.plants) p.visible = v
  }

  clear(): void {
    for (const p of this.plants) p.dispose()
    this.plants.length = 0
  }
}
