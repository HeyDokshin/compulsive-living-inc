import { BufferAttribute, BufferGeometry, type Mesh } from 'three'

/**
 * Rich things (a tree of 50 000 triangles) cast the shadow of their light copy: on the ground nobody can
 * tell, and the shadow pass costs a fifth. Both lie in one geometry, the copy after the thing itself; the
 * part that is drawn (`drawRange`) is the thing, but for the shadow pass.
 */

/** `rich` with `light` behind it, or null where the two are not built alike. */
export function joinCopy(rich: BufferGeometry, light: BufferGeometry): BufferGeometry | null {
  const names = Object.keys(rich.attributes)
  if (!rich.index || !light.index || names.length !== Object.keys(light.attributes).length) return null
  const out = new BufferGeometry()
  for (const name of names) {
    const a = rich.getAttribute(name)
    const b = light.getAttribute(name)
    if (!(a instanceof BufferAttribute) || !(b instanceof BufferAttribute)) return null
    if (a.itemSize !== b.itemSize || a.normalized !== b.normalized || a.array.constructor !== b.array.constructor) return null
    const array = new (a.array.constructor as Float32ArrayConstructor)(a.array.length + b.array.length)
    array.set(a.array)
    array.set(b.array, a.array.length)
    out.setAttribute(name, new BufferAttribute(array, a.itemSize, a.normalized))
  }
  const from = rich.getAttribute('position').count
  const index = new Uint32Array(rich.index.count + light.index.count)
  index.set(rich.index.array)
  for (let i = 0; i < light.index.count; i++) index[rich.index.count + i] = light.index.getX(i) + from
  out.setIndex(new BufferAttribute(index, 1))
  out.setDrawRange(0, rich.index.count)
  Object.assign(out.userData, rich.userData, { rich: rich.index.count, light: light.index.count })
  return out
}

function takeLight(this: Mesh): void {
  const { rich, light } = this.geometry.userData as { rich: number; light: number }
  this.geometry.setDrawRange(rich, light)
}

function takeRich(this: Mesh): void {
  this.geometry.setDrawRange(0, (this.geometry.userData as { rich: number }).rich)
}

/** The mesh (its geometry from `joinCopy`) casts the shadow of the copy. */
export function castByCopy(mesh: Mesh): void {
  mesh.onBeforeShadow = takeLight
  mesh.onAfterShadow = takeRich
}
