/** The weeds (entities of the weeds plugin), drawn with the rest of the lawn: a mesh per model, made again when one comes up or is pulled. */
import type { PluginApi } from '@sdk'
import type { Detail } from './detail'

type Three = PluginApi['render']['three']
type InstancedMesh = InstanceType<Three['InstancedMesh']>
interface Look {
  geo: NonNullable<ConstructorParameters<Three['InstancedMesh']>[0]>
  mat: InstanceType<Three['Material']>
}

export class Weeds {
  private meshes: InstancedMesh[] = []
  private dirty = true
  private standing

  constructor(
    private api: PluginApi,
    private detailed: Detail,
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
  update(looks: readonly Look[], visible: boolean): void {
    if (!this.dirty) return
    this.dirty = false
    this.clear()
    const n = this.standing.size
    if (!n || !looks.length) return
    const T = this.api.render.three
    const { ground } = this.api.render
    const meshes = looks.map((v) => new T.InstancedMesh(v.geo, v.mat, n))
    for (const mesh of meshes) mesh.count = 0
    const mat = new T.Matrix4()
    const q = new T.Quaternion()
    const up = new T.Vector3(0, 1, 0)
    const p = new T.Vector3()
    const s = new T.Vector3(1, 1, 1)
    const tint = new T.Color()
    for (const e of this.standing) {
      const t = e.transform
      q.setFromAxisAngle(up, t.rotY)
      const r = Math.abs((Math.sin(t.x * 12.9898 + t.z * 78.233) * 43758.5453) % 1)
      const mesh = meshes[Math.min(meshes.length - 1, Math.floor(r * meshes.length))]!
      mesh.setMatrixAt(mesh.count, mat.compose(p.set(t.x, t.y + ground.lift(t.x, t.z) - ground.snowDepth(t.x, t.z), t.z), q, s))
      mesh.setColorAt(mesh.count++, tint.setRGB(0.3 + r * 0.4, r, 0))
    }
    for (const mesh of meshes) {
      if (!mesh.count) {
        mesh.dispose()
        continue
      }
      this.detailed.loose(mesh)
      mesh.castShadow = true
      mesh.receiveShadow = true
      mesh.visible = visible
      this.api.render.add(mesh)
      this.meshes.push(mesh)
    }
  }

  setVisible(v: boolean): void {
    for (const m of this.meshes) m.visible = v
  }

  clear(): void {
    for (const m of this.meshes) {
      this.api.render.remove(m)
      m.dispose()
    }
    this.meshes.length = 0
    this.detailed.clearLoose()
  }
}
