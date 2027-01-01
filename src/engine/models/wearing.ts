/** What a skinned character has on (`skinned.attachment`): each thing put in its place on the body as it stands, hung on its bone, and in the weather with its wearer. */
import { MathUtils, type Material, type Matrix4, type Mesh, type Object3D } from 'three'
import { WEAR, type ModelDef } from './defs'
import type { Stout } from './girth'
import { hangingWear, type Hanging } from './softParts'

const { DEG2RAD } = MathUtils
/** Something worn tilts as if its weight hung this far under it (the file's units). */
const REACH = 0.25

type Fit = NonNullable<NonNullable<ModelDef['skinned']>['attachment']>[number]
/** `place`: from where things are on the body the fit is of to where they are on this one. */
export type Placed = Fit & { place?: Matrix4 }

/** Where things go on one with another's head: what is on the `head` (a bone) as on that one's own body, `place`d with it, the rest as on this one. */
export const fitsUnder = (own: readonly Fit[], other: readonly Fit[], head: string | undefined, place: Matrix4): Placed[] => [
  ...own.filter((fit) => fit.bone !== head),
  ...other.filter((fit) => fit.bone === head).map((fit) => ({ ...fit, place })),
]

/**
 * Puts on `body` what there is for each slot (`part`), tells of each, and says which of them tilt. `wide`: what stands on
 * the trunk of a body so stout, all but on the `head`'s bone.
 */
export function putOn(
  body: Object3D,
  fits: readonly Placed[],
  part: ((slot: string) => Object3D | undefined) | undefined,
  each: (thing: Object3D) => void,
  wide?: Stout | null,
  head?: string,
): Hanging[] {
  const tilting: Hanging[] = []
  for (const fit of fits) {
    const bone = body.getObjectByName(fit.bone)
    const thing = bone && part?.(fit.slot)
    if (!bone || !thing) continue
    thing.position.set(...fit.at)
    thing.rotation.set(fit.turn[0] * DEG2RAD, fit.turn[1] * DEG2RAD, fit.turn[2] * DEG2RAD)
    thing.scale.set(...fit.scale)
    if (fit.place) thing.applyMatrix4(fit.place)
    else if (fit.bone !== head) wide?.wear(thing)
    // Preserve model-space placement while converting to the bone's local axes.
    bone.attach(thing)
    const tilt = fit.tilt ?? WEAR[fit.slot].tilt
    if (tilt) tilting.push(hangingWear(thing, REACH, tilt))
    each(thing)
  }
  return tilting
}

/** What stands up from the head goes under the hat that is on it. */
export function tuckUnder(body: Object3D, soft: readonly Hanging[]): void {
  for (const { object, tuck } of soft) if (tuck) body.getObjectByName(object.name)?.scale.setScalar(tuck)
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
