import { BufferAttribute, BufferGeometry, Color, Mesh, type Group, type Material } from 'three'
import { leafShadow } from './leafMaterial'

/** A thing that stands where it is put (world units, radians: first leant back by `rotX`, then turned by `rotY`). */
export interface StillThing {
  model: string
  palette?: Record<string, string>
  x: number
  y: number
  z: number
  rotY?: number
  rotX?: number
  scale?: number
  /** All of it in this one colour: the shape of a thing that is not here. Such things take one draw, whatever they are made of. */
  paint?: string
}

export interface StillPart {
  geo: BufferGeometry
  at: Omit<StillThing, 'model' | 'palette'>
  scale: number
  /** Which of the things it is of. */
  thing?: number
}

/** What a shape without its own surface keeps. */
const BARE = ['position', 'normal', 'color']

/** A crystal is drawn by its facets and keeps no normals; its bare shape gets those of the facets. */
function faceted(geo: BufferGeometry): BufferGeometry {
  const out = geo.toNonIndexed()
  out.computeVertexNormals()
  out.setIndex(Array.from({ length: out.getAttribute('position').count }, (_, i) => i))
  return out
}

/** Only their shapes and colours, whatever they are made of; `thing`: which of the things each corner is of. */
export function mergeBare(all: readonly StillPart[]): BufferGeometry {
  const parts = all.map((p) => (p.geo.hasAttribute('normal') ? p : { ...p, geo: faceted(p.geo) }))
  const out = mergeStill(parts, BARE)
  const thing = new Float32Array(out.getAttribute('position').count)
  const color = out.getAttribute('color')
  const paint = new Color()
  let from = 0
  for (const { geo, at, thing: n = 0 } of parts) {
    const to = from + geo.getAttribute('position').count
    thing.fill(n, from, to)
    if (at.paint) {
      paint.set(at.paint)
      for (let i = from; i < to; i++) color.setXYZ(i, paint.r, paint.g, paint.b)
    } else if (!geo.hasAttribute('color')) for (let i = from; i < to; i++) color.setXYZ(i, 1, 1, 1)
    from = to
  }
  out.setAttribute('thing', new BufferAttribute(thing, 1))
  return out
}

/** One geometry of many, each where it stands. They draw with one material, so they have the same attributes (or these of them are kept). */
export function mergeStill(parts: readonly StillPart[], names: readonly string[] = Object.keys(parts[0]!.geo.attributes)): BufferGeometry {
  const out = new BufferGeometry()
  let points = 0
  let corners = 0
  for (const p of parts) {
    points += p.geo.getAttribute('position').count
    corners += p.geo.index!.count
  }
  const index = new Uint32Array(corners)
  for (const name of names) {
    const n = parts[0]!.geo.getAttribute(name)?.itemSize ?? 3
    const data = new Float32Array(points * n)
    let o = 0
    for (const { geo, at, scale } of parts) {
      const a = geo.getAttribute(name) as BufferAttribute | undefined
      if (!a) {
        o += geo.getAttribute('position').count * n
        continue
      }
      const moved = name === 'position'
      const turned = moved || name === 'normal'
      const k = moved ? scale : 1
      const c = Math.cos(at.rotY ?? 0)
      const s = Math.sin(at.rotY ?? 0)
      const cx = Math.cos(at.rotX ?? 0)
      const sx = Math.sin(at.rotX ?? 0)
      for (let i = 0; i < a.count; i++, o += n) {
        if (!turned) {
          for (let j = 0; j < n; j++) data[o + j] = a.getComponent(i, j)
          continue
        }
        const x = a.getX(i) * k
        const y = a.getY(i) * k
        const z = a.getZ(i) * k
        const y1 = y * cx - z * sx
        const z1 = y * sx + z * cx
        data[o] = x * c + z1 * s + (moved ? at.x : 0)
        data[o + 1] = y1 + (moved ? at.y : 0)
        data[o + 2] = -x * s + z1 * c + (moved ? at.z : 0)
      }
    }
    out.setAttribute(name, new BufferAttribute(data, n))
  }
  let from = 0
  let o = 0
  for (const { geo } of parts) {
    const a = geo.index!
    for (let i = 0; i < a.count; i++) index[o++] = a.getX(i) + from
    from += geo.getAttribute('position').count
  }
  out.setIndex(new BufferAttribute(index, 1))
  out.computeBoundingSphere()
  return out
}

/** One see-through thing on its own: such are drawn far to near, so they can't be merged. */
export function sortedMesh(geometry: BufferGeometry, material: Material, at: StillPart['at'], scale: number): Mesh {
  const mesh = new Mesh(geometry, material)
  mesh.position.set(at.x, at.y, at.z)
  mesh.rotation.set(at.rotX ?? 0, at.rotY ?? 0, 0, 'YXZ')
  mesh.scale.setScalar(scale * (at.scale ?? 1))
  mesh.receiveShadow = true
  return mesh
}

/**
 * Put them into `group`, one mesh per material (each see-through one by itself); the geometries made go to `merged`.
 * `plain` draws those in one colour; `own`: all of them, bare, drawn with this instead of their materials.
 */
export function addStill(
  group: Group,
  things: readonly StillThing[],
  merged: BufferGeometry[],
  geometryOf: (t: StillThing, cb: (geo: BufferGeometry, scale: number, material: Material) => void) => void,
  plain: Material,
  own?: Material,
): void {
  const byMaterial = new Map<Material, StillPart[]>()
  const bare: StillPart[] = []
  things.forEach((t, thing) =>
    geometryOf(t, (geo, scale, material) => {
      if (own || t.paint) return void bare.push({ geo, at: t, scale: scale * (t.scale ?? 1), thing })
      if (material.transparent) {
        group.add(sortedMesh(geo, material, t, scale))
        return
      }
      const parts = byMaterial.get(material)
      const part = { geo, at: t, scale: scale * (t.scale ?? 1) }
      if (parts) parts.push(part)
      else byMaterial.set(material, [part])
    }),
  )
  if (bare.length) {
    const geo = mergeBare(bare)
    merged.push(geo)
    const mesh = new Mesh(geo, own ?? plain)
    mesh.receiveShadow = true
    group.add(mesh)
  }
  for (const [material, parts] of byMaterial) {
    const geo = mergeStill(parts)
    merged.push(geo)
    const mesh = new Mesh(geo, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    const shadow = leafShadow(material)
    if (shadow) mesh.customDepthMaterial = shadow
    group.add(mesh)
  }
}

/** One thing as a mesh of its own, casting and taking shadows (`shadow`: what its leaves cast them with). */
export function shadedMesh(geo: BufferGeometry, material: Material, shadow?: Material | null): Mesh {
  const mesh = new Mesh(geo, material)
  if (shadow) mesh.customDepthMaterial = shadow
  mesh.castShadow = !geo.userData.map && !material.transparent
  mesh.receiveShadow = true
  return mesh
}
