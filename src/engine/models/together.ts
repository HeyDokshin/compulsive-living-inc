/**
 * Many things that move by themselves drawn in a few draws (insects in a museum's hall): all of one material are one mesh,
 * each part of them on a bone that stands where the part does. Whoever moves them goes on as before; only the drawing is
 * taken over. The pictures on insects' wings are laid into one.
 * Tested in tests/engine/models/together.test.ts.
 */
import {
  type Bone,
  BufferAttribute,
  BufferGeometry,
  Color,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  type MeshLambertMaterial,
  RGBAFormat,
  Skeleton,
  SkinnedMesh,
  SRGBColorSpace,
  type Group,
  type Material,
  type Object3D,
} from 'three'
import { castAs } from '../render/depthKinds'
import type { SceneUniforms } from '../render/SceneUniforms'
import { Shelves } from './drawings'
import type { FaceRect } from './made'
import { wingMaterial } from './wing'

export interface TogetherThing {
  object: Object3D
  /** All of it in this one colour: the shape of one that is not here. */
  paint?: string
  /** It throws a shadow (by default as its parts do). */
  shadow?: boolean
}

interface Part {
  mesh: Mesh
  shadow: boolean
  paint: Color | null
  /** Its first bone, and how many it has. */
  from: number
  bones: number
}

const shown = (o: Object3D | null): boolean => {
  for (; o; o = o.parent) if (!o.visible) return false
  return true
}

/** What is out of sight draws nothing: all its corners in one place. */
class Bones extends Skeleton {
  constructor(
    bones: Bone[],
    inverses: Matrix4[],
    private readonly parts: readonly Part[],
  ) {
    super(bones, inverses)
  }

  override update(): void {
    super.update()
    const into = this.boneMatrices as Float32Array | null
    if (into) for (const p of this.parts) if (!shown(p.mesh)) into.fill(0, p.from * 16, (p.from + p.bones) * 16)
  }
}

const pictureOf = (mesh: Mesh) => mesh.geometry.userData.map as DataTexture | undefined

/** Several small pictures in one; one that is painted over keeps only its outline. */
function wingSheet(parts: readonly Part[]): { map: DataTexture; at: FaceRect[] } {
  const shelves = new Shelves()
  const places = new Map<string, FaceRect>()
  const at = parts.map(({ mesh, paint }) => {
    const pic = pictureOf(mesh)!
    const key = `${pic.uuid}${paint ? '|shape' : ''}`
    let place = places.get(key)
    if (!place) {
      const found = shelves.place(pic.image.width, pic.image.height)
      if (!found) throw new Error('too many wings to draw together')
      places.set(key, (place = found))
    }
    return place
  })
  const { width, height } = shelves
  const rgba = new Uint8Array(width * height * 4)
  const done = new Set<FaceRect>()
  parts.forEach(({ mesh, paint }, i) => {
    const place = at[i]!
    if (done.has(place)) return
    done.add(place)
    const [x, y, w, h] = place
    const from = pictureOf(mesh)!.image.data as Uint8Array
    for (let row = 0; row < h; row++)
      for (let k = 0; k < w; k++) {
        const a = (row * w + k) * 4
        const b = ((y + row) * width + x + k) * 4
        for (let c = 0; c < 3; c++) rgba[b + c] = paint ? 255 : from[a + c]!
        rgba[b + 3] = from[a + 3]!
      }
  })
  const map = new DataTexture(rgba, width, height, RGBAFormat)
  map.colorSpace = SRGBColorSpace
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 4
  map.needsUpdate = true
  return { map, at }
}

/** The parts in one geometry, each following its own bones. `uv`: where in the shared picture each has its own. */
export function mergeParts(parts: readonly Part[], sheet?: { size: readonly [number, number]; at: readonly FaceRect[] }): BufferGeometry {
  const out = new BufferGeometry()
  const points = parts.reduce((n, p) => n + p.mesh.geometry.getAttribute('position').count, 0)
  const first = parts[0]!.mesh.geometry
  const names = Object.keys(first.attributes).filter((n) => n !== 'skinIndex' && n !== 'skinWeight')
  if (!names.includes('color')) names.push('color')
  for (const name of names) {
    const n = first.getAttribute(name)?.itemSize ?? 3
    const data = new Float32Array(points * n)
    let o = 0
    parts.forEach(({ mesh, paint }, part) => {
      const a = mesh.geometry.getAttribute(name) as BufferAttribute | undefined
      const count = mesh.geometry.getAttribute('position').count
      const [x, y, w, h] = sheet?.at[part] ?? [0, 0, 1, 1]
      const [wide, high] = sheet?.size ?? [1, 1]
      for (let i = 0; i < count; i++, o += n) {
        if (name === 'color' && (paint || !a)) {
          data[o] = paint?.r ?? 1
          data[o + 1] = paint?.g ?? 1
          data[o + 2] = paint?.b ?? 1
        } else if (name === 'uv' && a) {
          data[o] = (x + a.getX(i) * w) / wide
          data[o + 1] = (y + a.getY(i) * h) / high
        } else if (a && !(name === 'gloss' && paint)) for (let k = 0; k < n; k++) data[o + k] = a.getComponent(i, k)
      }
    })
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  const skinIndex = new Uint16Array(points * 4)
  const skinWeight = new Float32Array(points * 4)
  const index = new Uint32Array(parts.reduce((n, p) => n + p.mesh.geometry.index!.count, 0))
  let at = 0
  let o = 0
  for (const { mesh, from } of parts) {
    const g = mesh.geometry
    const count = g.getAttribute('position').count
    const bone = g.getAttribute('skinIndex')
    const weight = g.getAttribute('skinWeight')
    for (let i = 0; i < count; i++)
      for (let k = 0; k < 4; k++) {
        skinIndex[(at + i) * 4 + k] = from + (bone?.getComponent(i, k) ?? 0)
        skinWeight[(at + i) * 4 + k] = weight?.getComponent(i, k) ?? (k ? 0 : 1)
      }
    for (let i = 0; i < g.index!.count; i++) index[o++] = g.index!.getX(i) + at
    at += count
  }
  out.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4))
  out.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4))
  out.setIndex(new BufferAttribute(index, 1))
  return out
}

/** Put what draws them into `group` (which stays where the world's corner is) and stop drawing them one by one; returns how to free it. */
export function drawTogether(uniforms: SceneUniforms, group: Group, things: readonly TogetherThing[]): () => void {
  const by = new Map<Material | string, Part[]>()
  for (const { object, paint, shadow } of things) {
    const color = paint ? new Color(paint) : null
    object.traverse((o) => {
      if (!(o instanceof Mesh) || Array.isArray(o.material)) return
      const wing = o.geometry.userData.wing as string | undefined
      const key = wing && pictureOf(o) ? wing : o.material
      const part = { mesh: o, shadow: shadow ?? (o.castShadow && !color), paint: color, from: 0, bones: o instanceof SkinnedMesh ? o.skeleton.bones.length : 1 }
      const parts = by.get(key)
      if (parts) parts.push(part)
      else by.set(key, [part])
    })
  }
  const free: Array<() => void> = []
  for (const [key, parts] of by) {
    const bones: Bone[] = []
    const inverses: Matrix4[] = []
    for (const p of parts) {
      p.from = bones.length
      if (p.mesh instanceof SkinnedMesh) {
        bones.push(...p.mesh.skeleton.bones)
        inverses.push(...p.mesh.skeleton.boneInverses)
      } else {
        // (all a skeleton asks of a bone is where it is)
        bones.push(p.mesh as Object3D as Bone)
        inverses.push(new Matrix4())
      }
    }
    let material: Material
    let geometry: BufferGeometry
    if (typeof key === 'string') {
      const { map, at } = wingSheet(parts)
      geometry = mergeParts(parts, { size: [map.image.width, map.image.height], at })
      Object.assign(geometry.userData, { map, wing: key })
      material = wingMaterial(uniforms, geometry, new Map())
      ;(material as MeshLambertMaterial).vertexColors = true
      free.push(() => (map.dispose(), material.dispose()))
    } else {
      geometry = mergeParts(parts)
      material = key
    }
    const mesh = new SkinnedMesh(geometry, material)
    const skeleton = new Bones(bones, inverses, parts)
    mesh.bind(skeleton, new Matrix4())
    mesh.frustumCulled = false
    mesh.receiveShadow = true
    mesh.castShadow = parts.some((p) => p.shadow) && !(material.alphaTest > 0)
    castAs(mesh, 'skinned')
    group.add(mesh)
    // (out of every camera's layers, still moved with what it hangs on)
    for (const p of parts) p.mesh.layers.disableAll()
    free.push(() => (geometry.dispose(), skeleton.dispose()))
  }
  return () => {
    for (const f of free) f()
    for (const parts of by.values()) for (const p of parts) p.mesh.layers.set(0)
  }
}
