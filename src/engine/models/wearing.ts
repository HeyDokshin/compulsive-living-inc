/** What a skinned character has on (`skinned.attachment`): each thing put in its place on the body as it stands, hung on its bone, and in the weather with its wearer. */
import { MathUtils, type Material, type Matrix4, type Mesh, type Object3D } from 'three'
import { WEAR, type ModelDef } from './defs'
import type { Stout } from './girth'
import { hangingWear, type Hanging } from './softParts'

type Fit = NonNullable<NonNullable<ModelDef['skinned']>['attachment']>[number]
/** `place`: from the body the fit is of to this one (a hat goes with another's head). */
export type PlacedFit = Fit & { place?: Matrix4 }

/** Something worn tilts as if its weight hung this far under it (the file's units). */
const WEAR_REACH = 0.25
const { DEG2RAD } = MathUtils

/** The things of `part` on their fits; `wide`: what stands on the trunk of a body so stout, all but on the head's bone. Returns them with those that swing. */
export function putOn(
  body: Object3D,
  fits: readonly PlacedFit[],
  part: (slot: string) => Object3D | undefined,
  wide: Stout | null | undefined,
  head: string | undefined,
) {
  const things: Object3D[] = []
  const swing: Hanging[] = []
  for (const fit of fits) {
    const bone = body.getObjectByName(fit.bone)
    const thing = bone && part(fit.slot)
    if (!bone || !thing) continue
    thing.position.set(...fit.at)
    thing.rotation.set(fit.turn[0] * DEG2RAD, fit.turn[1] * DEG2RAD, fit.turn[2] * DEG2RAD)
    thing.scale.set(...fit.scale)
    if (fit.place) thing.applyMatrix4(fit.place)
    else if (fit.bone !== head) wide?.wear(thing)
    // Preserve model-space placement while converting to the bone's local axes.
    bone.attach(thing)
    const tilt = fit.tilt ?? WEAR[fit.slot].tilt
    if (tilt) swing.push(hangingWear(thing, WEAR_REACH, tilt))
    things.push(thing)
  }
  return { things, swing }
}

/** Gives a thing materials of its wearer's own (`own`); its model may come later than the body. */
export function dress(thing: Object3D, gone: () => boolean, own: (m: Material) => Material): void {
  const put = (o: Object3D) =>
    o.traverse((part) => {
      const mesh = part as Mesh
      if (mesh.isMesh && !gone()) mesh.material = Array.isArray(mesh.material) ? mesh.material.map(own) : own(mesh.material)
    })
  for (const o of thing.children) put(o)
  thing.addEventListener('childadded', ({ child }) => put(child))
}
