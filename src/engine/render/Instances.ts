import { type BufferAttribute, InstancedMesh, type BufferGeometry, type Material, type Object3D } from 'three'
import { widthAt } from './EntityOffsets'

const START = 32
/** Numbers kept per instance to see whether it moved: x, y, z, turn, scale, extra, tilt x, tilt z, height, leaves out. */
const SLOT = 10
/** An instanced mesh that grows, and uploads only when something in it really changed. */
export class Instances {
  mesh: InstancedMesh
  private slots = new Float32Array(START * SLOT)
  private n = 0
  private dirty = false
  private maskDirty = false

  constructor(
    private parent: Object3D,
    private geometry: BufferGeometry,
    private material: Material,
    private setup: (mesh: InstancedMesh, capacity: number) => void,
  ) {
    this.mesh = this.create(START)
  }

  begin(): void {
    this.n = 0
  }

  /**
   * Put the next instance at (x, y, z), turned around y, scaled; `extra` = any per-instance number;
   * `tiltX`, `tiltZ` lean it (radians, around its own x and z, after the turn — a tree's crown swaying);
   * `tall`: this share of its own height, as much wider (it lands and squashes); `out`: how many of its leaves are out.
   */
  push(x: number, y: number, z: number, rotY: number, scale: number, extra = 0, tiltX = 0, tiltZ = 0, tall = 1, out = 0): void {
    const i = this.n++
    if (i >= this.mesh.instanceMatrix.count) this.grow()
    const s = this.slots
    const o = i * SLOT
    // Only the mask changes while a still tree fades. Never upload its matrix for that.
    if (this.mesh.instanceColor && (s[o + 5] !== Math.fround(extra) || s[o + 9] !== Math.fround(out))) {
      this.mesh.instanceColor.setXY(i, Math.abs(extra), extra < 0 ? 1 : out)
      this.maskDirty = true
      s[o + 5] = extra
      s[o + 9] = out
    }
    if (
      s[o] === Math.fround(x) &&
      s[o + 1] === Math.fround(y) &&
      s[o + 2] === Math.fround(z) &&
      s[o + 3] === Math.fround(rotY) &&
      s[o + 4] === Math.fround(scale) &&
      s[o + 5] === Math.fround(extra) &&
      s[o + 6] === Math.fround(tiltX) &&
      s[o + 7] === Math.fround(tiltZ) &&
      s[o + 8] === Math.fround(tall)
    )
      return
    s[o] = x
    s[o + 1] = y
    s[o + 2] = z
    s[o + 3] = rotY
    s[o + 4] = scale
    s[o + 5] = extra
    s[o + 6] = tiltX
    s[o + 7] = tiltZ
    s[o + 8] = tall
    this.dirty = true
    const m = this.mesh.instanceMatrix.array
    // turn (y) · tilt x · tilt z, scaled; column-major
    const c = Math.cos(rotY)
    const k = Math.sin(rotY)
    const ca = Math.cos(tiltX)
    const sa = Math.sin(tiltX)
    const cb = Math.cos(tiltZ)
    const sb = Math.sin(tiltZ)
    const p = i * 16
    const high = scale * tall
    const wide = tall === 1 ? scale : scale * widthAt(tall)
    m[p] = (c * cb + k * sa * sb) * wide
    m[p + 1] = ca * sb * wide
    m[p + 2] = (c * sa * sb - k * cb) * wide
    m[p + 4] = (k * sa * cb - c * sb) * high
    m[p + 5] = ca * cb * high
    m[p + 6] = (k * sb + c * sa * cb) * high
    m[p + 8] = k * ca * wide
    m[p + 9] = -sa * wide
    m[p + 10] = c * ca * wide
    m[p + 12] = x
    m[p + 13] = y
    m[p + 14] = z
    m[p + 15] = 1
    const alpha = this.mesh.geometry.getAttribute('aAlpha')
    if (alpha) alpha.setX(i, extra)
  }

  end(): void {
    this.mesh.count = this.n
    this.mesh.visible = this.n > 0
    if (this.maskDirty && this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true
      this.maskDirty = false
    }
    if (!this.dirty) return
    this.dirty = false
    this.mesh.instanceMatrix.needsUpdate = true
    const alpha = this.mesh.geometry.getAttribute('aAlpha')
    if (alpha) alpha.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.dispose()
  }

  private create(capacity: number): InstancedMesh {
    const mesh = new InstancedMesh(this.geometry, this.material, capacity)
    mesh.instanceMatrix.array.fill(0)
    mesh.frustumCulled = false // the entity renderer only hands over what is in view
    this.setup(mesh, capacity)
    this.parent.add(mesh)
    return mesh
  }

  private grow(): void {
    const old = this.mesh
    const alpha = this.geometry.getAttribute('aAlpha') as BufferAttribute | undefined
    const capacity = old.instanceMatrix.count * 2
    this.mesh = this.create(capacity)
    ;(this.mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array)
    if (old.instanceColor && this.mesh.instanceColor) this.mesh.instanceColor.array.set(old.instanceColor.array)
    old.removeFromParent()
    old.dispose()
    const alphaNow = this.mesh.geometry.getAttribute('aAlpha') as BufferAttribute | undefined
    if (alpha && alphaNow) (alphaNow.array as Float32Array).set(alpha.array as Float32Array)
    // the next frame writes everything again
    this.slots = new Float32Array(capacity * SLOT).fill(NaN)
    this.dirty = true
  }
}
